<?php
/**
 * Parcel tracking on store orders: a "Parcel tracking" box on the WooCommerce order screen (courier, tracking number,
 * link). Customers see it in My account, on the order page, in WooCommerce's order emails and in the apps.
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Couriers the desk can pick; %s in a link is the tracking number. No link: that courier has no page to open directly. */
function wt_couriers() {
	return array(
		'Delhivery'  => 'https://www.delhivery.com/track-v2/package/%s',
		'Blue Dart'  => 'https://www.bluedart.com/trackdartresultthirdparty?trackFor=0&trackNo=%s',
		'Xpressbees' => 'https://www.xpressbees.com/shipment/tracking?awbNo=%s',
		'Ekart'      => 'https://ekartlogistics.com/shipmenttrack/%s',
		'Shiprocket' => 'https://shiprocket.co/tracking/%s',
		'BigShip'    => '',
		'DTDC'       => '',
		'India Post' => '',
		'Other'      => '',
	);
}

/** @return array{courier:string,number:string,url:string} Empty strings when the parcel has no tracking yet. */
function wt_order_tracking( $order ) {
	$number  = trim( (string) ( $order->get_meta( '_wt_tracking' ) ?: $order->get_meta( '_tracking_number' ) ) );
	$courier = trim( (string) $order->get_meta( '_wt_courier' ) );
	$url     = trim( (string) $order->get_meta( '_wt_track_url' ) );
	if ( '' === $url && '' !== $number ) {
		foreach ( wt_couriers() as $name => $link ) { // "Delhivery Surface 5 kg" is Delhivery.
			if ( $link && 0 === stripos( str_replace( ' ', '', $courier ), str_replace( ' ', '', $name ) ) ) {
				$url = sprintf( $link, rawurlencode( $number ) );
				break;
			}
		}
	}
	return array( 'courier' => 'Other' === $courier ? '' : $courier, 'number' => $number, 'url' => $url );
}

/** "Delhivery, tracking number 123" */
function wt_tracking_line( $t ) {
	return ( $t['courier'] ? $t['courier'] . ', tracking' : 'Tracking' ) . ' number ' . $t['number'];
}

function wt_track_clean( $number ) {
	return mb_substr( preg_replace( '/[^A-Za-z0-9\-\/]/', '', (string) $number ), 0, 60 );
}

/** Saves the box. Returns true when something changed, or WP_Error. */
function wt_save_order_tracking( $order, $courier, $number, $url, $tell ) {
	$courier = mb_substr( trim( (string) $courier ), 0, 60 ) ?: 'Other';
	$number  = wt_track_clean( $number );
	$url     = trim( (string) $url );
	if ( '' !== $url ) {
		$url = esc_url_raw( $url, array( 'https' ) );
		if ( '' === $url || strlen( $url ) > 400 ) {
			return new WP_Error( 'wt_track', 'The tracking link must start with https://' );
		}
	}
	if ( '' === $number && '' !== $url ) {
		return new WP_Error( 'wt_track', 'Enter the tracking number as well as the link.' );
	}
	if ( '' === $number ) {
		$courier = '';
	}
	$was = array( (string) $order->get_meta( '_wt_courier' ), (string) $order->get_meta( '_wt_tracking' ), (string) $order->get_meta( '_wt_track_url' ) );
	if ( array( $courier, $number, $url ) === $was ) {
		return false;
	}
	foreach ( array( '_wt_courier' => $courier, '_wt_tracking' => $number, '_wt_track_url' => $url ) as $k => $v ) {
		if ( '' === $v ) {
			$order->delete_meta_data( $k );
		} else {
			$order->update_meta_data( $k, $v );
		}
	}
	$order->save();
	$t = wt_order_tracking( $order );
	if ( '' === $t['number'] ) {
		$order->add_order_note( 'Parcel tracking removed.', 0, true );
	} elseif ( $tell ) {
		// A note to the customer: WooCommerce emails it and lists it on their order page.
		$order->add_order_note( 'Your order is on its way. ' . wt_tracking_line( $t ) . '.' . ( $t['url'] ? ' Track it here: ' . $t['url'] : '' ), 1, true );
	} else {
		$order->add_order_note( 'Parcel tracking saved: ' . wt_tracking_line( $t ) . '.', 0, true );
	}
	// App orders: the app shows it, and tells the customer the parcel is on its way.
	$app = (string) $order->get_meta( '_wt_app_order' );
	if ( $app && 'quote' !== $app && '' !== wt_conn_secret() && defined( 'WT_CONNECTOR_URL' ) && WT_CONNECTOR_URL ) {
		$GLOBALS['wt_conn_queue'][ 'order|' . $order->get_id() ] = array( 'order', (string) $order->get_id(), 'update', false );
	}
	return true;
}

/* ---------- the box on the order screen ---------- */

add_action(
	'add_meta_boxes',
	function () {
		if ( ! function_exists( 'wc_get_page_screen_id' ) ) {
			return;
		}
		foreach ( array_unique( array( 'shop_order', wc_get_page_screen_id( 'shop-order' ) ) ) as $screen ) {
			add_meta_box( 'wt-tracking', 'Parcel tracking', 'wt_tracking_box', $screen, 'side', 'high' );
		}
	}
);

function wt_tracking_box( $post_or_order ) {
	$order = $post_or_order instanceof WC_Order ? $post_or_order : wc_get_order( $post_or_order->ID ?? 0 );
	if ( ! $order ) {
		return;
	}
	$t   = wt_order_tracking( $order );
	$now = (string) $order->get_meta( '_wt_courier' );
	wp_nonce_field( 'wt_tracking', 'wt_tracking_nonce' );
	echo '<p><label for="wt-courier"><b>Courier</b></label><br><select id="wt-courier" name="wt_courier" style="width:100%">';
	foreach ( array_unique( array_filter( array_merge( array_keys( wt_couriers() ), array( $now ) ) ) ) as $c ) {
		echo '<option' . selected( $now, $c, false ) . '>' . esc_html( $c ) . '</option>';
	}
	echo '</select></p><p><label for="wt-trackno"><b>Tracking number (AWB)</b></label><br><input id="wt-trackno" name="wt_tracking_no" type="text" style="width:100%" value="' . esc_attr( $t['number'] ) . '"></p>';
	echo '<p><label for="wt-trackurl"><b>Tracking link</b> (optional)</label><br><input id="wt-trackurl" name="wt_track_url" type="url" style="width:100%" placeholder="https://" value="' . esc_attr( (string) $order->get_meta( '_wt_track_url' ) ) . '"><br><span class="description">Delhivery, Blue Dart, Xpressbees, Ekart and Shiprocket get a link by themselves. For the others, paste the link you were given.</span></p>';
	echo '<p><label><input type="checkbox" name="wt_track_tell" value="1" checked> Email the customer</label></p>';
	if ( $t['url'] ) {
		echo '<p><a href="' . esc_url( $t['url'] ) . '" target="_blank" rel="noopener">Open tracking page</a></p>';
	}
	echo '<p class="description">Press <b>Update</b> to save. When the parcel arrives, set the order to Completed.</p>';
}

add_action(
	'woocommerce_process_shop_order_meta',
	function ( $order_id ) {
		if ( ! isset( $_POST['wt_tracking_nonce'], $_POST['wt_tracking_no'] ) || ! wp_verify_nonce( sanitize_key( $_POST['wt_tracking_nonce'] ), 'wt_tracking' ) || ! current_user_can( 'edit_shop_orders' ) ) {
			return;
		}
		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			return;
		}
		$r = wt_save_order_tracking( $order, sanitize_text_field( wp_unslash( $_POST['wt_courier'] ?? '' ) ), sanitize_text_field( wp_unslash( $_POST['wt_tracking_no'] ) ), sanitize_text_field( wp_unslash( $_POST['wt_track_url'] ?? '' ) ), ! empty( $_POST['wt_track_tell'] ) );
		if ( is_wp_error( $r ) && class_exists( 'WC_Admin_Meta_Boxes' ) ) {
			WC_Admin_Meta_Boxes::add_error( $r->get_error_message() );
		}
	},
	60 // After WooCommerce has saved the order itself.
);

/* ---------- BigShip's own plugin ("Bigship REST API") ---------- */

/**
 * BigShip sends the courier and tracking number when the shipment is made, normally together with the status
 * "completed". That would tell the customer the parcel was delivered, and give reward points, on the day it leaves.
 * So the first message for a parcel only saves the tracking; "completed" is accepted once the parcel is on its way.
 */
function wt_is_bigship_tracking( $request ) {
	return '/bigshiprestapi/v1/update-order-tracking' === untrailingslashit( $request->get_route() );
}

add_filter(
	'rest_request_before_callbacks',
	function ( $response, $handler, $request ) {
		if ( ! wt_is_bigship_tracking( $request ) || ! function_exists( 'wc_get_order' ) ) {
			return $response;
		}
		$status = preg_replace( '/^wc-/', '', sanitize_key( (string) $request->get_param( 'status' ) ) );
		$order  = 'completed' === $status ? wc_get_order( absint( $request->get_param( 'order_id' ) ) ) : null;
		if ( $order && wt_order_tracking( $order )['number'] !== wt_track_clean( $request->get_param( 'tracking_number' ) ) ) {
			$request->set_param( 'status', '' );
		}
		return $response;
	},
	10,
	3
);

add_filter(
	'rest_request_after_callbacks',
	function ( $response, $handler, $request ) {
		if ( ! wt_is_bigship_tracking( $request ) || ! $response instanceof WP_REST_Response || 200 !== $response->get_status() ) {
			return $response;
		}
		$order = wc_get_order( absint( $request->get_param( 'order_id' ) ) );
		if ( $order ) {
			$url = (string) $request->get_param( 'tracking_url' );
			wt_save_order_tracking( $order, sanitize_text_field( (string) ( $request->get_param( 'courier_name' ) ?: 'BigShip' ) ), $request->get_param( 'tracking_number' ), 0 === strpos( $url, 'https://' ) ? $url : '', true );
		}
		return $response;
	},
	10,
	3
);

/* ---------- what the customer sees on the website ---------- */

add_action(
	'woocommerce_order_details_before_order_table',
	function ( $order ) {
		$t = $order instanceof WC_Order ? wt_order_tracking( $order ) : array( 'number' => '' );
		if ( '' === $t['number'] ) {
			return;
		}
		echo '<p class="wt-tracking"><b>Your parcel:</b> ' . esc_html( wt_tracking_line( $t ) ) . ( $t['url'] ? ' &middot; <a href="' . esc_url( $t['url'] ) . '" target="_blank" rel="noopener">Track parcel</a>' : '' ) . '</p>';
	}
);

/** Later order emails (Completed, invoice) repeat it. The "on its way" note already carries it. */
add_action(
	'woocommerce_email_before_order_table',
	function ( $order, $to_admin, $plain, $email = null ) {
		$t = $to_admin || ! $order instanceof WC_Order || ( $email && 'customer_note' === $email->id ) ? array( 'number' => '' ) : wt_order_tracking( $order );
		if ( '' === $t['number'] ) {
			return;
		}
		if ( $plain ) {
			echo esc_html( wt_tracking_line( $t ) . ( $t['url'] ? ': ' . $t['url'] : '' ) ) . "\n\n";
		} else {
			echo '<p><b>Your parcel:</b> ' . esc_html( wt_tracking_line( $t ) ) . ( $t['url'] ? ' &middot; <a href="' . esc_url( $t['url'] ) . '">Track parcel</a>' : '' ) . '</p>';
		}
	},
	10,
	4
);
