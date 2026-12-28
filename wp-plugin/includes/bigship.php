<?php
/**
 * BigShip deliveries (Unified Outbound API 1.5): prices, booking, label, cancel and tracking for store orders,
 * from a "Ship with BigShip" box on the WooCommerce order screen. Sign-in details are in Settings, BigShip.
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const WT_BS_URL = 'https://api.bigship.direct/api/outbound/';

function wt_bs_on() {
	$s = wt_config()['settings'];
	return ! empty( $s['bigshipUser'] ) && ! empty( $s['bigshipPass'] ) && ! empty( $s['bigshipKey'] );
}

/** The staging copy may look at prices, but a booking is real money and a real pickup. */
function wt_bs_can_book() {
	return ! ( 'staging' === wp_get_environment_type() || false !== strpos( home_url( '/' ), '/yamato' ) );
}

/** @return string|WP_Error */
function wt_bs_token( $fresh = false ) {
	$s   = wt_config()['settings'];
	$key = 'wt_bs_tok_' . substr( hash_hmac( 'sha256', $s['bigshipUser'] . '|' . $s['bigshipPass'] . '|' . $s['bigshipKey'], wp_salt() ), 0, 20 );
	$had = get_transient( $key );
	if ( is_string( $had ) && 0 === strpos( $had, 'ERR:' ) ) {
		return new WP_Error( 'wt_bs_login', substr( $had, 4 ) );
	}
	if ( $had && ! $fresh ) {
		return $had;
	}
	$r = wp_remote_post(
		WT_BS_URL . 'login',
		array(
			'timeout' => 25,
			'headers' => array( 'Content-Type' => 'application/json', 'Accept' => 'application/json' ),
			'body'    => wp_json_encode( array( 'username' => $s['bigshipUser'], 'password' => $s['bigshipPass'], 'access_key' => $s['bigshipKey'] ) ),
		)
	);
	if ( is_wp_error( $r ) ) {
		return new WP_Error( 'wt_bs_net', 'BigShip could not be reached. Try again in a minute.' );
	}
	$b = json_decode( wp_remote_retrieve_body( $r ), true );
	if ( empty( $b['status'] ) || empty( $b['data']['token'] ) ) {
		$msg = 'BigShip did not accept the sign-in: ' . sanitize_text_field( (string) ( $b['message'] ?? 'no reason given' ) );
		if ( wp_remote_retrieve_response_code( $r ) < 500 ) {
			set_transient( $key, 'ERR:' . $msg, 5 * MINUTE_IN_SECONDS ); // Do not hammer a wrong password.
		}
		return new WP_Error( 'wt_bs_login', $msg );
	}
	$ends = strtotime( (string) ( $b['data']['tokenExpiringAt'] ?? '' ) );
	set_transient( $key, (string) $b['data']['token'], max( 60, min( DAY_IN_SECONDS, ( $ends ? $ends - time() : HOUR_IN_SECONDS ) - 300 ) ) );
	return (string) $b['data']['token'];
}

/**
 * One call. $kind: get, json or form (place-order wants multipart).
 *
 * @return array|WP_Error The "data" part. Error code wt_bs_net means the answer never came: it may still have worked.
 */
function wt_bs_call( $kind, $path, $data = array(), $again = true ) {
	$token = wt_bs_token( ! $again );
	if ( is_wp_error( $token ) ) {
		return new WP_Error( 'wt_bs_login', $token->get_error_message() );
	}
	$url  = WT_BS_URL . $path;
	$args = array( 'timeout' => 40, 'method' => 'get' === $kind ? 'GET' : 'POST', 'headers' => array( 'Authorization' => 'Bearer ' . $token, 'Accept' => 'application/json' ) );
	if ( 'get' === $kind ) {
		$url                            = $data ? $url . '?' . http_build_query( $data ) : $url;
		$args['headers']['Content-Type'] = 'application/json';
	} elseif ( 'json' === $kind ) {
		$args['headers']['Content-Type'] = 'application/json';
		$args['body']                    = wp_json_encode( $data );
	} else {
		$mark = 'wt' . wp_generate_password( 24, false );
		$body = '';
		foreach ( $data as $k => $v ) {
			$body .= "--$mark\r\nContent-Disposition: form-data; name=\"$k\"\r\n\r\n$v\r\n";
		}
		$args['headers']['Content-Type'] = 'multipart/form-data; boundary=' . $mark;
		$args['body']                    = $body . "--$mark--\r\n";
	}
	$r = wp_remote_request( $url, $args );
	if ( is_wp_error( $r ) ) {
		return new WP_Error( 'wt_bs_net', 'BigShip did not answer. Try again in a minute.' );
	}
	$code = (int) wp_remote_retrieve_response_code( $r );
	if ( 401 === $code && $again ) {
		return wt_bs_call( $kind, $path, $data, false );
	}
	$b = json_decode( wp_remote_retrieve_body( $r ), true );
	if ( $code >= 500 || ! is_array( $b ) ) {
		return new WP_Error( 'wt_bs_net', 'BigShip had a problem answering. Try again in a minute.' );
	}
	if ( empty( $b['status'] ) ) {
		$why = array();
		foreach ( (array) ( $b['errors'] ?? array() ) as $e ) {
			$why[] = is_array( $e ) ? implode( ' ', array_filter( $e, 'is_string' ) ) : (string) $e;
		}
		return new WP_Error( 'wt_bs_no', 'BigShip said: ' . sanitize_text_field( $why ? implode( ' ', $why ) : (string) ( $b['message'] ?? 'no reason given' ) ) );
	}
	return is_array( $b['data'] ?? null ) ? $b['data'] : array();
}

/** Pickup addresses saved in BigShip. @return array|WP_Error */
function wt_bs_warehouses() {
	$had = get_transient( 'wt_bs_wh' );
	if ( is_array( $had ) ) {
		return $had;
	}
	$d = wt_bs_call( 'get', 'get-warehouse-list', array( 'page' => 1, 'perPage' => 25, 'segment_type' => 'local', 'status' => 1 ) );
	if ( is_wp_error( $d ) ) {
		return $d;
	}
	$out = array();
	foreach ( (array) ( $d['warehouse'] ?? array() ) as $w ) {
		if ( ! empty( $w['warehouseId'] ) && '0' !== (string) ( $w['isActive'] ?? '1' ) ) {
			$out[] = array( 'id' => (int) $w['warehouseId'], 'name' => sanitize_text_field( ( $w['warehouseName'] ?? '' ) . ', ' . ( $w['city'] ?? '' ) ), 'pin' => preg_replace( '/\D/', '', (string) ( $w['pincode'] ?? '' ) ) );
		}
	}
	if ( $out ) {
		set_transient( 'wt_bs_wh', $out, HOUR_IN_SECONDS );
	}
	return $out;
}

/** BigShip's number for Prepaid or COD. */
function wt_bs_pay_mode( $cod ) {
	$list = get_transient( 'wt_bs_pay' );
	if ( ! is_array( $list ) ) {
		$list = wt_bs_call( 'get', 'get-payment-mode', array( 'segment_type' => 'domestic_b2c' ) );
		if ( is_wp_error( $list ) ) {
			return $list;
		}
		set_transient( 'wt_bs_pay', $list, DAY_IN_SECONDS );
	}
	foreach ( $list as $m ) {
		$n = strtolower( (string) ( $m['paymentModeName'] ?? '' ) );
		if ( $cod ? ( 0 === strpos( $n, 'cod' ) || false !== strpos( $n, 'cash on' ) ) : 0 === strpos( $n, 'prepaid' ) ) {
			return (int) $m['paymentModeId'];
		}
	}
	return new WP_Error( 'wt_bs_no', $cod ? 'Cash on delivery is not switched on in your BigShip account.' : 'BigShip has no prepaid option for this account.' );
}

/** A first guess at the packed parcel, from the products. A zero means a product has nothing filled in. */
function wt_bs_parcel( $order ) {
	$p    = array( 'weight' => 0.0, 'length' => 0.0, 'width' => 0.0, 'height' => 0.0 );
	$gaps = array();
	foreach ( $order->get_items() as $item ) {
		$prod = $item->get_product();
		$qty  = max( 1, (int) $item->get_quantity() );
		$w    = $prod ? (float) wc_get_weight( (float) $prod->get_weight(), 'kg' ) : 0;
		$d    = $prod ? array_map( function ( $x ) { return (float) wc_get_dimension( (float) $x, 'cm' ); }, array( $prod->get_length(), $prod->get_width(), $prod->get_height() ) ) : array( 0, 0, 0 );
		if ( $w <= 0 || min( $d ) <= 0 ) {
			$gaps[] = $item->get_name();
		}
		rsort( $d ); // Laid flat and stacked.
		$p['weight'] += $w * $qty;
		$p['length']  = max( $p['length'], $d[0] );
		$p['width']   = max( $p['width'], $d[1] );
		$p['height'] += $d[2] * $qty;
	}
	return array( array_map( function ( $x ) { return round( $x, 2 ); }, $p ), $gaps );
}

/** Who gets the parcel, checked. @return array|WP_Error */
function wt_bs_receiver( $order ) {
	$ship  = '' !== trim( (string) $order->get_shipping_address_1() );
	$g     = function ( $f ) use ( $order, $ship ) {
		return trim( (string) $order->{ 'get_' . ( $ship ? 'shipping_' : 'billing_' ) . $f }() );
	};
	$phone = preg_replace( '/\D/', '', $order->get_shipping_phone() ?: $order->get_billing_phone() );
	$phone = strlen( $phone ) > 10 ? substr( $phone, -10 ) : $phone;
	$state = $g( 'state' );
	$to    = array(
		'name'  => trim( $g( 'first_name' ) . ' ' . $g( 'last_name' ) ),
		'phone' => $phone,
		'pin'   => preg_replace( '/\D/', '', $g( 'postcode' ) ),
		'a1'    => $g( 'address_1' ),
		'a2'    => $g( 'address_2' ),
		'city'  => $g( 'city' ),
		'state' => WC()->countries->get_states( 'IN' )[ $state ] ?? $state,
	);
	if ( ! preg_match( '/^[6-9]\d{9}$/', $to['phone'] ) ) {
		return new WP_Error( 'wt_bs_no', 'The customer\'s mobile number on this order is missing or wrong. Correct it and save the order first.' );
	}
	if ( ! preg_match( '/^[1-9]\d{5}$/', $to['pin'] ) || '' === $to['a1'] || '' === $to['name'] ) {
		return new WP_Error( 'wt_bs_no', 'The delivery address needs a name, an address and a 6-digit PIN code. Correct it and save the order first.' );
	}
	return $to;
}

function wt_bs_is_cod( $order ) {
	return 'cod' === $order->get_payment_method();
}

/** Orders that may be shipped: paid, or cash on delivery, and still being worked on. */
function wt_bs_ready( $order ) {
	if ( 'processing' !== $order->get_status() ) {
		return new WP_Error( 'wt_bs_no', 'Only orders that are Processing can be shipped.' );
	}
	if ( ! wt_bs_is_cod( $order ) && ! $order->get_date_paid() ) {
		return new WP_Error( 'wt_bs_no', 'This order is not paid yet.' );
	}
	if ( (float) $order->get_total() <= 0 || (float) $order->get_total() >= 50000 ) {
		return new WP_Error( 'wt_bs_no', 'Orders of Rs 50,000 or more need an e-way bill. Book this one in the BigShip panel.' );
	}
	return true;
}

/** Couriers and prices for a parcel. Creates nothing in BigShip. @return array|WP_Error */
function wt_bs_prices( $order, $box, $wh ) {
	$ok  = wt_bs_ready( $order );
	$to  = is_wp_error( $ok ) ? $ok : wt_bs_receiver( $order );
	$cod = wt_bs_is_cod( $order );
	$pay = is_wp_error( $to ) ? $to : wt_bs_pay_mode( $cod );
	if ( is_wp_error( $pay ) ) {
		return $pay;
	}
	$total = round( (float) $order->get_total(), 2 );
	$d     = wt_bs_call(
		'json',
		'user-rate-calculator',
		array(
			'segment_type'  => 'domestic_b2c',
			'sourcePincode' => (int) $wh['pin'],
			'destPincode'   => (int) $to['pin'],
			'invoiceValue'  => $total,
			'paymentModeId' => $pay,
			'riskTypeId'    => 2,
			'boxes'         => array( array( 'no_of_box' => 1, 'box_length' => $box['length'], 'box_width' => $box['width'], 'box_height' => $box['height'], 'box_dead_weight' => $box['weight'] ) ),
		) + ( $cod ? array( 'codAmount' => $total ) : array() )
	);
	if ( is_wp_error( $d ) ) {
		return $d;
	}
	$out = array();
	foreach ( $d as $c ) {
		if ( ! empty( $c['courier_partner_id'] ) && isset( $c['totalCharge'] ) ) {
			$out[] = array( 'id' => (int) $c['courier_partner_id'], 'name' => sanitize_text_field( (string) $c['courierName'] ), 'type' => sanitize_text_field( (string) ( $c['courierType'] ?? '' ) ), 'days' => sanitize_text_field( (string) ( $c['tat'] ?? '' ) ), 'price' => round( (float) $c['totalCharge'], 2 ), 'kg' => (float) ( $c['weight'] ?? 0 ) );
		}
	}
	usort( $out, function ( $a, $b ) { return $a['price'] <=> $b['price']; } );
	return $out ? $out : new WP_Error( 'wt_bs_no', 'No courier delivers this parcel to PIN code ' . $to['pin'] . '.' );
}

function wt_bs_draft_data( $order, $box, $wh, $to, $pay, $ref ) {
	$total = round( (float) $order->get_total(), 2 );
	$cod   = wt_bs_is_cod( $order );
	$lines = array();
	$sum   = 0;
	$line  = function ( $name, $qty, $amount ) use ( $cod ) {
		return array( 'productName' => mb_substr( $name, 0, 100 ), 'qty' => $qty, 'amount' => round( $amount / $qty, 2 ), 'totalAmount' => $amount, 'collectableAmount' => $cod ? $amount : 0, 'categoryId' => '1' );
	};
	foreach ( $order->get_items() as $item ) {
		$amount  = round( (float) $item->get_total() + (float) $item->get_total_tax(), 2 );
		$sum    += $amount;
		$lines[] = $line( wp_strip_all_tags( $item->get_name() ), max( 1, (int) $item->get_quantity() ), $amount );
	}
	$rest = round( $total - $sum, 2 );
	if ( $rest > 0 ) {
		$lines[] = $line( 'Delivery and other charges', 1, $rest );
	} elseif ( $rest < 0 ) { // BigShip wants the lines to add up to the order total exactly.
		$lines = array( $line( 'Pet supplies, order ' . $order->get_order_number(), 1, $total ) );
	}
	return array(
		'segment_type'                => 'domestic_b2c',
		'MasterOrderPickUpLocation'   => $wh['id'],
		'MasterOrderReturnLocation'   => $wh['id'],
		'MasterOrderDate'             => gmdate( 'Y-m-d H:i:s' ),
		'MasterOrderPaymentMode'      => $pay,
		'OrderInvoiceNo'              => $ref,
		'MasterOrderInvoiceAmount'    => $total,
		'MasterOrderShippingEmail'    => $order->get_billing_email(),
		'MasterOrderShippingName'     => $to['name'],
		'MasterOrderShippingMobileNo' => $to['phone'],
		'MasterOrderShippingAddress'  => $to['a1'],
		'MasterOrderShippingAddress2' => $to['a2'],
		'MasterOrderShippingLandmark' => '',
		'MasterOrderShippingZipCode'  => $to['pin'],
		'MasterOrderShippingCountry'  => 'India',
		'MasterOrderShippingState'    => $to['state'],
		'MasterOrderShippingCity'     => $to['city'],
		'totalNumOfBoxes'             => 1,
		'boxes'                       => array(
			array(
				'weight_unit'    => 'kg',
				'dimension_unit' => 'cm',
				'noOfBoxes'      => 1,
				'dimensions'     => array( array( 'length' => $box['length'], 'breadth' => $box['width'], 'height' => $box['height'], 'weight' => $box['weight'] ) ),
				'products'       => $lines,
			),
		),
	);
}

/** @return array{state:string,id:string,courier:string,price:float,status:string,ref:int} state: '', draft, placing, placed, back, done */
function wt_bs_state( $order ) {
	$s = $order->get_meta( '_wt_bigship' );
	return array_merge( array( 'state' => '', 'id' => '', 'courier' => '', 'price' => 0, 'status' => '', 'ref' => 0, 'at' => 0 ), is_array( $s ) ? $s : array() );
}

function wt_bs_save( $order, $s, $open = null ) {
	$order->update_meta_data( '_wt_bigship', $s );
	if ( true === $open ) {
		$order->update_meta_data( '_wt_bigship_open', '1' );
	} elseif ( false === $open ) {
		$order->delete_meta_data( '_wt_bigship_open' );
	}
	$order->save();
}

/** Books the parcel. Costs money: one booking per order, and an unclear answer is never repeated by itself. */
function wt_bs_book( $order_id, $box, $wh, $courier, $max ) {
	global $wpdb;
	if ( ! wt_bs_can_book() ) {
		return new WP_Error( 'wt_bs_no', 'This is the staging copy, so nothing is booked. Prices are real.' );
	}
	$lock = 'wt_bs_' . $order_id;
	if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 0)', $lock ) ) ) {
		return new WP_Error( 'wt_bs_no', 'This order is being booked right now.' );
	}
	try {
		$order = wc_get_order( $order_id );
		$s     = wt_bs_state( $order );
		$ok    = wt_bs_ready( $order );
		if ( is_wp_error( $ok ) ) {
			return $ok;
		}
		if ( in_array( $s['state'], array( 'placing', 'placed', 'back' ), true ) ) {
			return new WP_Error( 'wt_bs_no', 'This order is already booked with BigShip.' );
		}
		if ( '' !== wt_order_tracking( $order )['number'] ) {
			return new WP_Error( 'wt_bs_no', 'This order already has a tracking number.' );
		}
		$to  = wt_bs_receiver( $order );
		$pay = is_wp_error( $to ) ? $to : wt_bs_pay_mode( wt_bs_is_cod( $order ) );
		if ( is_wp_error( $pay ) ) {
			return $pay;
		}
		$s['ref'] = (int) $s['ref'] + 1;
		wt_bs_save( $order, $s );
		$d = wt_bs_call( 'json', 'create-order', wt_bs_draft_data( $order, $box, $wh, $to, $pay, $order->get_order_number() . ( $s['ref'] > 1 ? '-' . $s['ref'] : '' ) ) );
		if ( is_wp_error( $d ) ) {
			return $d;
		}
		$id = sanitize_text_field( (string) ( $d['CustomGlobalOrderId'] ?? '' ) );
		if ( '' === $id ) {
			return new WP_Error( 'wt_bs_no', 'BigShip did not return an order number. Nothing was booked.' );
		}
		$s = array_merge( $s, array( 'state' => 'draft', 'id' => $id ) );
		wt_bs_save( $order, $s );
		$rates = wt_bs_call( 'json', 'courier-wise-shipment-cost', array( 'MasterCustomOrderId' => $id ) );
		if ( is_wp_error( $rates ) ) {
			return $rates;
		}
		$pick = null;
		foreach ( (array) ( $rates['calculatedRates'] ?? array() ) as $r ) {
			if ( (int) ( $r['courierId'] ?? 0 ) === $courier ) {
				$pick = $r;
			}
		}
		if ( ! $pick ) {
			return new WP_Error( 'wt_bs_no', 'That courier is no longer available for this parcel. Nothing was booked. Check the prices again.' );
		}
		$price = (float) str_replace( ',', '', (string) ( $pick['total'] ?? $pick['total_freight'] ?? 0 ) );
		if ( $price <= 0 || $price > $max + 1 ) {
			return new WP_Error( 'wt_bs_no', sprintf( 'The price is now Rs %s, not Rs %s. Nothing was booked. Check the prices again.', number_format( $price, 2 ), number_format( $max, 2 ) ) );
		}
		// Written down before the paid step: if the answer gets lost, nobody can book the same parcel again.
		$s = array_merge( $s, array( 'state' => 'placing', 'courier' => sanitize_text_field( (string) $pick['courierName'] ), 'price' => $price, 'status' => '', 'at' => time() ) );
		wt_bs_save( $order, $s, true );
		$p = wt_bs_call( 'form', 'place-order', array( 'MasterCustomOrderId' => $id, 'courierId' => $courier, 'invoiceType' => 'uploaded', 'riskTypeId' => 2 ) );
		if ( is_wp_error( $p ) ) {
			if ( 'wt_bs_net' === $p->get_error_code() ) {
				return new WP_Error( 'wt_bs_unsure', 'BigShip did not answer clearly, so this may or may not be booked. Press "Check with BigShip" in a minute.' );
			}
			wt_bs_save( $order, array_merge( $s, array( 'state' => 'draft' ) ), false );
			return $p;
		}
		wt_bs_placed( $order, $s, (string) ( $p['awb_assigned'] ?? '' ) );
		return true;
	} finally {
		$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
	}
}

function wt_bs_placed( $order, $s, $awb ) {
	wt_bs_save( $order, array_merge( $s, array( 'state' => 'placed', 'status' => $s['status'] ?: 'Booked' ) ), true );
	$order->add_order_note( sprintf( 'Booked with BigShip: %s, Rs %s, BigShip order %s.', $s['courier'], number_format( (float) $s['price'], 2 ), $s['id'] ), 0, true );
	if ( '' !== wt_track_clean( $awb ) ) {
		wt_save_order_tracking( $order, $s['courier'], $awb, '', true );
	}
}

function wt_bs_alert( $order, $text ) {
	$order->add_order_note( $text );
	$to = wt_config()['settings']['notifyEmail'];
	if ( $to ) {
		wp_mail( $to, 'Order ' . $order->get_order_number() . ': delivery needs attention', $text . "\n\n" . $order->get_edit_order_url() );
	}
}

/** Reads where the parcel is and moves the order along. @return true|WP_Error */
function wt_bs_refresh( $order ) {
	$s = wt_bs_state( $order );
	if ( ! in_array( $s['state'], array( 'placing', 'placed', 'back' ), true ) ) {
		return true;
	}
	if ( 'placing' === $s['state'] ) { // The booking's answer was lost: ask whether it went through.
		$d = wt_bs_call( 'get', 'order-shipment-details', array( 'MasterCustomOrderId' => $s['id'] ) );
		if ( is_wp_error( $d ) ) {
			return $d;
		}
		$o = (array) ( $d['getOrderDetails'] ?? array() );
		if ( '' === wt_track_clean( $o['AwbNumber'] ?? '' ) ) {
			return new WP_Error( 'wt_bs_no', 'BigShip shows no tracking number yet (' . sanitize_text_field( (string) ( $o['status'] ?? 'no status' ) ) . '). If it is not booked in the BigShip panel, press "Not booked, start again".' );
		}
		wt_bs_placed( $order, $s, (string) $o['AwbNumber'] );
		return true;
	}
	$d = wt_bs_call( 'get', 'track-order', array( 'CustomGlobalOrderId' => $s['id'] ) );
	if ( is_wp_error( $d ) ) {
		return $d;
	}
	$now = sanitize_text_field( (string) ( $d['order_status'] ?? $d['tag'] ?? '' ) );
	$awb = wt_track_clean( $d['tracking_number'] ?? '' );
	if ( '' !== $awb && '' === wt_order_tracking( $order )['number'] && 'back' !== $s['state'] ) {
		wt_save_order_tracking( $order, $s['courier'], $awb, '', true );
	}
	if ( '' === $now || $now === $s['status'] ) {
		return true;
	}
	$plain       = trim( preg_replace( '/[^a-z]+/', ' ', strtolower( $now ) ) );
	$s['status'] = $now;
	if ( 0 === strpos( $plain, 'rto' ) || false !== strpos( $plain, 'return' ) ) { // Not delivered: coming back to the shop.
		$home = false !== strpos( $plain, 'delivered' );
		$new  = 'back' !== $s['state'];
		$s['state'] = $home ? 'done' : 'back';
		wt_bs_save( $order, $s, ! $home );
		if ( $new || $home ) {
			wt_bs_alert( $order, $home ? 'The parcel came back to you undelivered (BigShip: ' . $now . '). Decide whether to refund, resend or cancel this order.' : 'The parcel was not delivered and is on its way back to you (BigShip: ' . $now . '). Call the customer.' );
		}
	} elseif ( 'delivered' === $plain ) {
		$s['state'] = 'done';
		wt_bs_save( $order, $s, false );
		if ( in_array( $order->get_status(), array( 'processing', 'on-hold' ), true ) ) {
			$order->update_status( 'completed', 'BigShip: delivered.' );
		}
	} elseif ( 0 === strpos( $plain, 'cancel' ) ) {
		wt_bs_save( $order, array_merge( $s, array( 'state' => '', 'id' => '' ) ), false );
		wt_save_order_tracking( $order, '', '', '', false );
		wt_bs_alert( $order, 'BigShip cancelled this parcel. Book it again if the customer still wants it.' );
	} else {
		wt_bs_save( $order, $s );
		$order->add_order_note( 'BigShip: ' . $now . '.' );
	}
	return true;
}

function wt_bs_cancel( $order ) {
	$s = wt_bs_state( $order );
	if ( 'placed' !== $s['state'] ) {
		return new WP_Error( 'wt_bs_no', 'There is no booking to cancel.' );
	}
	$d = wt_bs_call( 'json', 'cancel-order', array( 'CustomGlobalOrderId' => $s['id'], 'MasterCustomOrderId' => $s['id'] ) );
	if ( is_wp_error( $d ) ) {
		return $d;
	}
	wt_bs_save( $order, array_merge( $s, array( 'state' => '', 'id' => '', 'status' => 'Cancelled' ) ), false );
	wt_save_order_tracking( $order, '', '', '', false );
	$order->add_order_note( 'BigShip booking cancelled.', 0, true );
	return true;
}

/* ---------- every hour: where are the parcels ---------- */

add_action( 'wt_bs_tick', 'wt_bs_tick' );
add_action(
	'init',
	function () {
		if ( ! wp_next_scheduled( 'wt_bs_tick' ) ) {
			wp_schedule_event( time() + 300, 'hourly', 'wt_bs_tick' );
		}
	}
);

function wt_bs_tick() {
	if ( ! wt_bs_on() || ! function_exists( 'wc_get_orders' ) ) {
		return;
	}
	$ids = wc_get_orders( array( 'meta_key' => '_wt_bigship_open', 'meta_value' => '1', 'limit' => 200, 'return' => 'ids', 'type' => 'shop_order' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
	$at  = (int) get_option( 'wt_bs_at', 0 );
	$ids = array_merge( array_filter( $ids, function ( $i ) use ( $at ) { return $i > $at; } ), array_filter( $ids, function ( $i ) use ( $at ) { return $i <= $at; } ) );
	$end = time() + 50; // The rest continue next hour from where this stopped.
	foreach ( $ids as $id ) {
		$order = wc_get_order( $id );
		$r     = $order ? wt_bs_refresh( $order ) : true;
		update_option( 'wt_bs_at', $id, false );
		if ( time() > $end || ( is_wp_error( $r ) && 'wt_bs_login' === $r->get_error_code() ) ) {
			break;
		}
	}
}

/* ---------- the box on the order screen ---------- */

add_action(
	'add_meta_boxes',
	function () {
		if ( ! wt_bs_on() || ! function_exists( 'wc_get_page_screen_id' ) ) {
			return;
		}
		foreach ( array_unique( array( 'shop_order', wc_get_page_screen_id( 'shop-order' ) ) ) as $screen ) {
			add_meta_box( 'wt-bigship', 'Ship with BigShip', 'wt_bs_box', $screen, 'side', 'high' );
		}
	}
);

function wt_bs_box( $post_or_order ) {
	$order = $post_or_order instanceof WC_Order ? $post_or_order : wc_get_order( $post_or_order->ID ?? 0 );
	if ( ! $order ) {
		return;
	}
	$s   = wt_bs_state( $order );
	$btn = function ( $do, $text, $main = false ) {
		return '<button type="button" class="button' . ( $main ? ' button-primary' : '' ) . '" data-bs="' . esc_attr( $do ) . '">' . esc_html( $text ) . '</button> ';
	};
	echo '<div id="wt-bs" data-id="' . (int) $order->get_id() . '" data-nonce="' . esc_attr( wp_create_nonce( 'wt_bs_' . $order->get_id() ) ) . '">';
	if ( 'placing' === $s['state'] ) {
		echo '<p><b>Not sure if this is booked.</b> BigShip did not answer clearly.</p><p>' . $btn( 'refresh', 'Check with BigShip', true ) . '</p><p>' . $btn( 'reset', 'Not booked, start again' ) . '</p>'; // phpcs:ignore WordPress.Security.EscapeOutput
	} elseif ( in_array( $s['state'], array( 'placed', 'back', 'done' ), true ) ) {
		echo '<p><b>' . esc_html( $s['courier'] ) . '</b>, Rs ' . esc_html( number_format( (float) $s['price'], 2 ) ) . '<br>BigShip order ' . esc_html( $s['id'] ) . '<br>Now: <b' . ( 'back' === $s['state'] ? ' style="color:#b32d2e"' : '' ) . '>' . esc_html( $s['status'] ) . '</b></p>';
		if ( 'done' !== $s['state'] ) {
			$label = wp_nonce_url( admin_url( 'admin-ajax.php?action=wt_bs_label&id=' . $order->get_id() ), 'wt_bs_' . $order->get_id() );
			echo '<p><a class="button button-primary" target="_blank" rel="noopener" href="' . esc_url( $label ) . '">Print label</a> ' . $btn( 'refresh', 'Update status' ) . '</p>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		if ( 'placed' === $s['state'] ) {
			echo '<p>' . $btn( 'cancel', 'Cancel booking' ) . '</p>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '<p class="description">Tracking is saved on the order, and the order becomes Completed by itself when the parcel is delivered.</p>';
	} else {
		$ok = wt_bs_ready( $order );
		if ( is_wp_error( $ok ) ) {
			echo '<p>' . esc_html( $ok->get_error_message() ) . '</p></div>';
			return;
		}
		list( $p, $gaps ) = wt_bs_parcel( $order );
		if ( $gaps ) {
			echo '<p style="color:#b32d2e">No weight or size saved for: ' . esc_html( implode( ', ', $gaps ) ) . '. Fill it in below.</p>';
		}
		echo '<p><b>Packed parcel</b></p><p>';
		foreach ( array( 'weight' => 'Weight, kg', 'length' => 'Length, cm', 'width' => 'Width, cm', 'height' => 'Height, cm' ) as $k => $l ) {
			echo '<label style="display:inline-block;width:48%">' . esc_html( $l ) . '<br><input type="number" min="0" step="0.01" data-f="' . esc_attr( $k ) . '" value="' . esc_attr( $p[ $k ] ?: '' ) . '" style="width:95%"></label>';
		}
		echo '</p><p data-wh></p><p>' . $btn( 'prices', 'See couriers and prices', true ) . '</p><div data-list></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
		if ( ! wt_bs_can_book() ) {
			echo '<p class="description">Staging copy: prices are real, booking is switched off.</p>';
		}
	}
	echo '<p data-msg role="status" style="font-weight:600"></p></div>';
	?>
	<script>
	(function () {
		var box = document.getElementById('wt-bs'), q = function (s) { return box.querySelector(s); }, wh = 0;
		if (!box) return;
		function call(act, more) {
			var f = new FormData(); f.append('action', 'wt_bs'); f.append('do', act); f.append('id', box.dataset.id); f.append('nonce', box.dataset.nonce); f.append('wh', wh);
			box.querySelectorAll('[data-f]').forEach(function (i) { f.append(i.dataset.f, i.value); });
			Object.keys(more || {}).forEach(function (k) { f.append(k, more[k]); });
			var b = box.querySelectorAll('button'); b.forEach(function (x) { x.disabled = true; }); q('[data-msg]').textContent = 'Asking BigShip…';
			return fetch(ajaxurl, { method: 'POST', body: f, credentials: 'same-origin' }).then(function (r) { return r.json(); }).catch(function () { return { success: false, data: 'No answer. Reload this page before trying again.' }; }).then(function (r) {
				b.forEach(function (x) { x.disabled = false; }); q('[data-msg]').textContent = r.success ? '' : String(r.data || 'Something went wrong.'); return r;
			});
		}
		function list(d) {
			var l = q('[data-list]'), w = q('[data-wh]'); l.textContent = ''; w.textContent = 'Pickup from: '; wh = d.wh;
			var sel = document.createElement('select'); d.warehouses.forEach(function (x) { var o = document.createElement('option'); o.value = x.id; o.textContent = x.name; o.selected = x.id === d.wh; sel.appendChild(o); });
			sel.onchange = function () { wh = Number(sel.value); l.textContent = ''; }; w.appendChild(sel);
			d.prices.forEach(function (c) {
				var p = document.createElement('p'), t = document.createElement('span'), b = document.createElement('button');
				t.textContent = c.name + ': Rs ' + c.price.toFixed(2) + (c.days ? ', about ' + c.days + ' days' : '') + (c.kg ? ', charged as ' + c.kg + ' kg' : '') + ' '; p.appendChild(t);
				if (d.book) { b.type = 'button'; b.className = 'button'; b.textContent = 'Book'; b.onclick = function () { if (confirm('Book ' + c.name + ' for Rs ' + c.price.toFixed(2) + '? This is taken from your BigShip balance.')) call('book', { courier: c.id, max: c.price }).then(function (r) { if (r.success || /may or may not/.test(r.data)) location.reload(); }); }; p.appendChild(b); }
				l.appendChild(p);
			});
		}
		box.addEventListener('input', function (e) { if (e.target.dataset.f) q('[data-list]').textContent = ''; });
		box.addEventListener('click', function (e) {
			var a = e.target.dataset && e.target.dataset.bs; if (!a) return;
			if (a === 'prices') call(a).then(function (r) { if (r.success) list(r.data); });
			else if (a === 'cancel' ? confirm('Cancel this BigShip booking?') : a === 'reset' ? confirm('Only do this if the order is not booked in the BigShip panel, or you could pay twice. Continue?') : true) call(a).then(function (r) { if (r.success) location.reload(); });
		});
	})();
	</script>
	<?php
}

function wt_bs_ajax_order( $nonce ) {
	$id = absint( $_REQUEST['id'] ?? 0 );
	if ( ! wt_bs_on() || ! current_user_can( 'edit_shop_orders' ) || ! wp_verify_nonce( sanitize_key( $nonce ), 'wt_bs_' . $id ) ) {
		return null;
	}
	$order = wc_get_order( $id );
	return $order instanceof WC_Order ? $order : null;
}

add_action(
	'wp_ajax_wt_bs',
	function () {
		$order = wt_bs_ajax_order( $_POST['nonce'] ?? '' );
		if ( ! $order ) {
			wp_send_json_error( 'Reload this page and try again.' );
		}
		$do = sanitize_key( $_POST['do'] ?? '' );
		$r  = new WP_Error( 'wt_bs_no', 'Unknown action.' );
		if ( 'prices' === $do || 'book' === $do ) {
			$box = array();
			foreach ( array( 'weight' => 100, 'length' => 300, 'width' => 300, 'height' => 300 ) as $k => $top ) {
				$box[ $k ] = round( (float) ( $_POST[ $k ] ?? 0 ), 2 );
				if ( $box[ $k ] <= 0 || $box[ $k ] > $top ) {
					wp_send_json_error( 'Fill in the packed weight and all three sizes.' );
				}
			}
			$all = wt_bs_warehouses();
			if ( is_wp_error( $all ) || ! $all ) {
				wp_send_json_error( is_wp_error( $all ) ? $all->get_error_message() : 'No pickup address was found in your BigShip account.' );
			}
			$wh = $all[0];
			foreach ( $all as $w ) {
				$wh = absint( $_POST['wh'] ?? 0 ) === $w['id'] ? $w : $wh;
			}
			if ( 'prices' === $do ) {
				$p = wt_bs_prices( $order, $box, $wh );
				$r = is_wp_error( $p ) ? $p : array( 'prices' => $p, 'warehouses' => $all, 'wh' => $wh['id'], 'book' => wt_bs_can_book() );
			} else {
				$r = wt_bs_book( $order->get_id(), $box, $wh, absint( $_POST['courier'] ?? 0 ), (float) ( $_POST['max'] ?? 0 ) );
			}
		} elseif ( 'refresh' === $do ) {
			$r = wt_bs_refresh( $order );
		} elseif ( 'cancel' === $do ) {
			$r = wt_bs_cancel( $order );
		} elseif ( 'reset' === $do && 'placing' === wt_bs_state( $order )['state'] ) {
			wt_bs_save( $order, array_merge( wt_bs_state( $order ), array( 'state' => '', 'id' => '' ) ), false );
			$r = true;
		}
		is_wp_error( $r ) ? wp_send_json_error( $r->get_error_message() ) : wp_send_json_success( $r );
	}
);

add_action(
	'wp_ajax_wt_bs_label',
	function () {
		$order = wt_bs_ajax_order( $_GET['_wpnonce'] ?? '' );
		if ( ! $order ) {
			wp_die( 'Reload the order page and try again.' );
		}
		$d   = wt_bs_call( 'get', 'download-shipment-documents', array( 'CustomGlobalOrderId' => wt_bs_state( $order )['id'], 'document_type' => 'label' ) );
		$url = is_wp_error( $d ) ? '' : (string) ( $d['AttachmentData'] ?? '' );
		if ( ! preg_match( '#^https://([a-z0-9-]+\.)*bigship\.(direct|in)/#i', $url ) ) {
			wp_die( esc_html( is_wp_error( $d ) ? $d->get_error_message() : 'The label is not ready yet. Try again in a few minutes.' ) );
		}
		wp_redirect( $url ); // phpcs:ignore WordPress.Security.SafeRedirect
		exit;
	}
);
