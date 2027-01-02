<?php
/**
 * Event passes added by hand (cash / Google Pay / Razorpay link), with an optional discount,
 * and confirming online bookings that were paid but stayed "Pending payment".
 * Admins can always do this; booking staff only when the admin ticks "Can add event passes".
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function wt_evm_modes() {
	return array( 'Cash', 'Google Pay', 'Razorpay' );
}

function wt_evm_staff_on( $uid ) {
	return (bool) get_user_meta( $uid, 'wt_evpass_add', true );
}

/** Permission callback: admin, or on-duty booking staff with access. */
function wt_can_add_pass() {
	if ( current_user_can( 'manage_options' ) ) {
		return true;
	}
	if ( ! current_user_can( 'wt_desk' ) || ! wt_evm_staff_on( get_current_user_id() ) ) {
		return false;
	}
	return wt_can_desk();
}

function wt_evm_mode( $v ) {
	foreach ( wt_evm_modes() as $m ) {
		if ( 0 === strcasecmp( $m, trim( (string) $v ) ) ) {
			return $m;
		}
	}
	return '';
}

/** POST admin/events/{id}/manual – add a pass that was paid outside the website. */
function wt_api_pass_manual( $in ) {
	$e = wt_event( sanitize_key( $in['id'] ?? '' ) );
	if ( ! $e ) {
		return wt_err( 'Event not found.', 'wt_404', 404 );
	}
	if ( 'closed' === $e['status'] || $e['date'] < wt_today() ) {
		return wt_err( 'This event is closed or already over.' );
	}
	$name  = sanitize_text_field( $in['name'] ?? '' );
	$phone = wt_phone( $in['phone'] ?? '' );
	$email = sanitize_email( $in['email'] ?? '' );
	$mode  = wt_evm_mode( $in['mode'] ?? '' );
	if ( mb_strlen( trim( $name ) ) < 2 ) {
		return wt_err( 'Enter the customer\'s name.' );
	}
	if ( ! wt_valid_mobile( $phone ) ) {
		return wt_err( 'Enter a valid 10-digit mobile number.' );
	}
	if ( $email && ! is_email( $email ) ) {
		return wt_err( 'Enter a valid email address, or leave it empty.' );
	}
	if ( ! $mode ) {
		return wt_err( 'Choose how the customer paid.' );
	}
	$pub   = wt_event_public( $e );
	$want  = is_array( $in['items'] ?? null ) ? $in['items'] : array();
	$items = array();
	$sub   = 0;
	foreach ( $pub['passes'] as $p ) {
		$q = max( 0, (int) ( $want[ $p['id'] ] ?? 0 ) );
		if ( ! $q ) {
			continue;
		}
		if ( $q > 50 ) {
			return wt_err( sprintf( 'Up to 50 "%s" passes at a time.', $p['name'] ) );
		}
		if ( null !== $p['left'] && $q > $p['left'] ) {
			return wt_err( $p['left'] ? sprintf( 'Only %d "%s" passes are left.', $p['left'], $p['name'] ) : sprintf( '"%s" passes are sold out.', $p['name'] ) );
		}
		$items[] = array( 'pass' => $p['id'], 'name' => $p['name'], 'price' => $p['price'], 'qty' => $q, 'ppl' => $p['people'] );
		$sub    += $p['price'] * $q;
	}
	if ( ! $items ) {
		return wt_err( 'Choose at least one pass.' );
	}
	$cap = (int) ( $e['cap'] ?? 0 );
	if ( $cap > 0 ) {
		$room = max( 0, $cap - wt_event_people_sold( $e['id'] ) );
		$need = array_sum( array_map( 'wt_item_people', $items ) );
		if ( $need > $room ) {
			return wt_err( $room ? sprintf( 'Only %d more people can be booked for this event.', $room ) : 'This event is sold out.' );
		}
	}
	$disc = round( max( 0, (float) ( $in['discount'] ?? 0 ) ), 2 );
	if ( $disc > $sub ) {
		return wt_err( 'The discount cannot be more than the pass price (' . wt_money( $sub ) . ').' );
	}
	$total = round( $sub - $disc, 2 );
	$who   = wp_get_current_user();
	$rec   = wt_rec_insert(
		'evpass',
		array(
			'event'    => $e['id'],
			'title'    => $e['title'],
			'date'     => $e['date'],
			'city'     => $e['city'],
			'name'     => $name,
			'phone'    => $phone,
			'email'    => $email,
			'items'    => $items,
			'subtotal' => $sub,
			'discount' => $disc,
			'total'    => $total,
			'amount'   => $total,
			'status'   => 'Pending payment',
			'ts'       => time(),
			'checked'  => 0,
			'manual'   => 1,
			'note'     => sanitize_text_field( $in['note'] ?? '' ),
			'addedBy'  => $who->display_name ? $who->display_name : $who->user_login,
		),
		'EP'
	);
	return array( 'pass' => wt_pass_confirm( $rec, $mode, sanitize_text_field( $in['payId'] ?? '' ) ) );
}

/** GET admin/events/{id}/pending – online bookings that never came back from Razorpay. */
function wt_api_event_pending( $in ) {
	$e = wt_event( sanitize_key( $in['id'] ?? '' ) );
	if ( ! $e ) {
		return wt_err( 'Event not found.', 'wt_404', 404 );
	}
	$list = array();
	foreach ( wt_event_passes( $e['id'] ) as $p ) {
		if ( 'Pending payment' !== $p['status'] ) {
			continue;
		}
		$list[] = array(
			'id'      => $p['id'],
			'name'    => $p['name'],
			'phone'   => $p['phone'],
			'email'   => $p['email'] ?? '',
			'items'   => $p['items'],
			'total'   => $p['total'],
			'created' => $p['created'] ?? '',
			'order'   => $p['rzpOrder'] ?? '',
		);
	}
	return array( 'list' => $list );
}

/** POST admin/passes/{ref}/paid – confirm a pending booking and send the pass. */
function wt_api_pass_markpaid( $in ) {
	$p = wt_rec_get( 'evpass', strtoupper( sanitize_text_field( $in['ref'] ?? '' ) ) );
	if ( ! $p ) {
		return wt_err( 'No pass with this ID.', 'wt_404', 404 );
	}
	if ( 'Pending payment' !== $p['status'] ) {
		return wt_err( 'This pass is already ' . strtolower( $p['status'] ) . '.' );
	}
	$mode = wt_evm_mode( $in['mode'] ?? 'Razorpay' );
	if ( ! $mode ) {
		return wt_err( 'Choose how the customer paid.' );
	}
	$who          = wp_get_current_user();
	$p['manual']  = 1;
	$p['addedBy'] = ( $who->display_name ? $who->display_name : $who->user_login ) . ' (marked paid)';
	return array( 'pass' => wt_pass_confirm( $p, $mode, sanitize_text_field( $in['payId'] ?? '' ) ) );
}

/** POST admin/staff/{uid}/evpass – admin turns "Can add event passes" on or off. */
function wt_api_staff_evpass( $in ) {
	$uid = (int) ( $in['uid'] ?? 0 );
	$u   = get_userdata( $uid );
	if ( ! $u || ! in_array( 'wt_desk', (array) $u->roles, true ) ) {
		return wt_err( 'Staff member not found.' );
	}
	$on = ! empty( $in['on'] );
	if ( $on ) {
		update_user_meta( $uid, 'wt_evpass_add', 1 );
	} else {
		delete_user_meta( $uid, 'wt_evpass_add' );
	}
	return array( 'ok' => true, 'on' => $on );
}

/** GET admin/staff/evpass – who has access. */
function wt_api_staff_evpass_list() {
	$out = array();
	foreach ( get_users( array( 'role' => 'wt_desk', 'number' => 200 ) ) as $u ) {
		$out[] = array(
			'id'   => $u->ID,
			'name' => $u->display_name ? $u->display_name : $u->user_login,
			'on'   => wt_evm_staff_on( $u->ID ),
		);
	}
	return array( 'list' => $out );
}

/** Lets the app know whether this staff member may add passes. */
function wt_evm_can_add_flag() {
	if ( current_user_can( 'manage_options' ) ) {
		return true;
	}
	return current_user_can( 'wt_desk' ) && wt_evm_staff_on( get_current_user_id() );
}

add_action(
	'rest_api_init',
	function () {
		$routes = array(
			array( 'POST', 'admin/events/(?P<id>[a-z0-9]+)/manual', 'wt_can_add_pass', 'wt_api_pass_manual' ),
			array( 'GET', 'admin/events/(?P<id>[a-z0-9]+)/pending', 'wt_can_add_pass', 'wt_api_event_pending' ),
			array( 'POST', 'admin/passes/(?P<ref>[A-Za-z0-9\-]+)/paid', 'wt_can_add_pass', 'wt_api_pass_markpaid' ),
			array( 'GET', 'admin/staff/evpass', 'wt_can_admin', 'wt_api_staff_evpass_list' ),
			array( 'POST', 'admin/staff/(?P<uid>\d+)/evpass', 'wt_can_admin', 'wt_api_staff_evpass' ),
		);
		foreach ( $routes as $rt ) {
			register_rest_route(
				'wt/v1',
				'/' . $rt[1],
				array(
					'methods'             => $rt[0],
					'permission_callback' => $rt[2],
					'callback'            => wt_rest( $rt[3] ),
				)
			);
		}
	}
);

/* ---------- Razorpay check: confirm passes that were paid but never confirmed in the browser ---------- */

/** Payments Razorpay has for one of our orders. @return array|WP_Error */
function wt_rzp_order_payments( $order_id ) {
	list( $key, $secret ) = wt_rzp_keys();
	$res                  = wp_remote_get(
		'https://api.razorpay.com/v1/orders/' . rawurlencode( $order_id ) . '/payments',
		array(
			'timeout' => 15,
			'headers' => array( 'Authorization' => 'Basic ' . base64_encode( $key . ':' . $secret ) ), // phpcs:ignore
		)
	);
	if ( is_wp_error( $res ) ) {
		return $res;
	}
	$body = json_decode( wp_remote_retrieve_body( $res ), true );
	if ( wp_remote_retrieve_response_code( $res ) >= 300 || ! isset( $body['items'] ) ) {
		return new WP_Error( 'wt_rzp', $body['error']['description'] ?? 'Razorpay did not answer.' );
	}
	return (array) $body['items'];
}

function wt_rzp_capture( $payment_id, $paise ) {
	list( $key, $secret ) = wt_rzp_keys();
	$res                  = wp_remote_post(
		'https://api.razorpay.com/v1/payments/' . rawurlencode( $payment_id ) . '/capture',
		array(
			'timeout' => 15,
			'headers' => array(
				'Authorization' => 'Basic ' . base64_encode( $key . ':' . $secret ), // phpcs:ignore
				'Content-Type'  => 'application/json',
			),
			'body'    => wp_json_encode( array( 'amount' => (int) $paise, 'currency' => 'INR' ) ),
		)
	);
	return ! is_wp_error( $res ) && wp_remote_retrieve_response_code( $res ) < 300;
}

/**
 * Ask Razorpay about one pending pass. Confirms it (and sends the pass) when the money came in.
 * @return string paid | unpaid | skip | error
 */
function wt_evm_sync_pass( $rec ) {
	if ( empty( $rec['rzpOrder'] ) || ! wt_rzp_ready() ) {
		return 'skip';
	}
	$pays = wt_rzp_order_payments( $rec['rzpOrder'] );
	if ( is_wp_error( $pays ) ) {
		return 'error';
	}
	$want = (int) round( (float) $rec['total'] * 100 );
	$hit  = null;
	foreach ( $pays as $p ) {
		if ( 'captured' === ( $p['status'] ?? '' ) && empty( $p['amount_refunded'] ) ) { // money given back is not a sale
			$hit = $p;
			break;
		}
	}
	if ( ! $hit ) {
		foreach ( $pays as $p ) {
			if ( 'authorized' === ( $p['status'] ?? '' ) && (int) $p['amount'] === $want && wt_rzp_capture( $p['id'], $want ) ) {
				$hit = $p;
				break;
			}
		}
	}
	// One at a time per pass, so the customer gets it once.
	return wt_conn_locked(
		'EP' . $rec['id'],
		function () use ( $rec, $hit ) {
			$fresh = wt_rec_get( 'evpass', $rec['id'] );
			if ( ! $fresh || 'Pending payment' !== $fresh['status'] ) {
				return 'skip'; // confirmed meanwhile by the browser or another check
			}
			if ( ! $hit ) {
				$fresh['rzpCheckedAt'] = time();
				wt_rec_save( 'evpass', $fresh );
				return 'unpaid';
			}
			$fresh['autoConfirmed'] = wt_now_label();
			wt_pass_confirm( $fresh, 'Online', $hit['id'] );
			return 'paid';
		}
	);
}

/** Check pending passes from the last 15 days (optionally one event). */
function wt_evm_sync_pending( $event_id = '', $limit = 40 ) {
	$out = array( 'paid' => 0, 'unpaid' => 0, 'error' => 0, 'skip' => 0, 'ids' => array() );
	$n   = 0;
	foreach ( wt_rec_list( 'evpass', array( 'status' => 'Pending payment' ), 'id DESC', 300 ) as $rec ) {
		if ( $event_id && $rec['event'] !== $event_id ) {
			continue;
		}
		if ( empty( $rec['rzpOrder'] ) || (int) ( $rec['ts'] ?? 0 ) < time() - 15 * DAY_IN_SECONDS ) {
			continue;
		}
		if ( $n++ >= $limit ) {
			break;
		}
		$r = wt_evm_sync_pass( $rec );
		++$out[ $r ];
		if ( 'paid' === $r ) {
			$out['ids'][] = $rec['id'];
		}
	}
	return $out;
}

/** POST admin/events/{id}/sync – the "Check with Razorpay" button. */
function wt_api_event_sync( $in ) {
	$e = wt_event( sanitize_key( $in['id'] ?? '' ) );
	if ( ! $e ) {
		return wt_err( 'Event not found.', 'wt_404', 404 );
	}
	if ( ! wt_rzp_ready() ) {
		return wt_err( 'Razorpay keys are not saved in Settings.' );
	}
	return wt_evm_sync_pending( $e['id'], 60 );
}

// Every 5 minutes in the background as well.
add_filter(
	'cron_schedules',
	function ( $s ) {
		$s['wt_5min'] = array( 'interval' => 300, 'display' => 'Every 5 minutes' );
		return $s;
	}
);
add_action(
	'init',
	function () {
		if ( ! wp_next_scheduled( 'wt_evpass_sync' ) ) {
			wp_schedule_event( time() + 60, 'wt_5min', 'wt_evpass_sync' );
		}
	}
);
add_action(
	'wt_evpass_sync',
	function () {
		wt_evm_sync_pending( '', 40 );
	}
);
add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'wt/v1',
			'/admin/events/(?P<id>[a-z0-9]+)/sync',
			array(
				'methods'             => 'POST',
				'permission_callback' => 'wt_can_add_pass',
				'callback'            => wt_rest( 'wt_api_event_sync' ),
			)
		);
	}
);
