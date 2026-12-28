<?php
/**
 * Razorpay: the server creates the order and verifies the payment signature,
 * so a booking is only marked paid when Razorpay confirms it.
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function wt_rzp_keys() {
	$s = wt_config()['settings'];
	return array( trim( (string) $s['razorpayKey'] ), trim( (string) $s['razorpaySecret'] ) );
}

function wt_rzp_ready() {
	list( $k, $sec ) = wt_rzp_keys();
	return '' !== $k && '' !== $sec;
}

/** @return array|WP_Error Razorpay order. */
function wt_rzp_create_order( $amount_rupees, $receipt, $notes = array() ) {
	list( $key, $secret ) = wt_rzp_keys();
	$res                  = wp_remote_post(
		'https://api.razorpay.com/v1/orders',
		array(
			'timeout' => 15,
			'headers' => array(
				'Authorization' => 'Basic ' . base64_encode( $key . ':' . $secret ), // phpcs:ignore
				'Content-Type'  => 'application/json',
			),
			'body'    => wp_json_encode(
				array(
					'amount'   => (int) round( $amount_rupees * 100 ),
					'currency' => 'INR',
					'receipt'  => substr( $receipt, 0, 40 ),
					'notes'    => $notes,
				)
			),
		)
	);
	if ( is_wp_error( $res ) ) {
		return new WP_Error( 'wt_rzp', 'Could not reach Razorpay. Please try again or choose Pay after service.' );
	}
	$body = json_decode( wp_remote_retrieve_body( $res ), true );
	if ( wp_remote_retrieve_response_code( $res ) >= 300 || empty( $body['id'] ) ) {
		$msg = isset( $body['error']['description'] ) ? $body['error']['description'] : 'Razorpay did not accept the request.';
		return new WP_Error( 'wt_rzp', 'Online payment is unavailable right now (' . $msg . '). Please choose Pay after service.' );
	}
	return $body;
}

function wt_rzp_verify( $order_id, $payment_id, $signature ) {
	list( , $secret ) = wt_rzp_keys();
	if ( ! $secret || ! $order_id || ! $payment_id || ! $signature ) {
		return false;
	}
	$expected = hash_hmac( 'sha256', $order_id . '|' . $payment_id, $secret );
	return hash_equals( $expected, (string) $signature );
}

/**
 * The payment taken for a Razorpay order: its payment ID, '' when nothing (or only a refunded payment) was taken,
 * null when Razorpay could not be asked.
 */
function wt_rzp_captured( $order_id ) {
	list( $key, $secret ) = wt_rzp_keys();
	$res                  = wp_remote_get(
		'https://api.razorpay.com/v1/orders/' . rawurlencode( $order_id ) . '/payments',
		array(
			'timeout' => 8,
			'headers' => array( 'Authorization' => 'Basic ' . base64_encode( $key . ':' . $secret ) ), // phpcs:ignore
		)
	);
	$code = is_wp_error( $res ) ? 0 : (int) wp_remote_retrieve_response_code( $res );
	if ( 400 === $code || 404 === $code ) {
		return ''; // Razorpay does not know this order (made with other keys): nothing to confirm, and no reason to stop.
	}
	$body = $code ? json_decode( wp_remote_retrieve_body( $res ), true ) : null;
	if ( ! is_array( $body ) || 200 !== $code || ! isset( $body['items'] ) ) {
		return null;
	}
	foreach ( $body['items'] as $p ) {
		if ( 'captured' === ( $p['status'] ?? '' ) && $order_id === ( $p['order_id'] ?? '' ) && empty( $p['amount_refunded'] ) ) {
			return sanitize_text_field( (string) $p['id'] );
		}
	}
	return '';
}

/**
 * Customers who close the page right after paying: Razorpay has the money but the browser never told the website.
 * Every 5 minutes, unpaid website bookings and event passes of the last two days are checked with Razorpay, and the
 * ones that were paid are confirmed. Often in the first hour, then once an hour.
 */
function wt_rzp_sweep() {
	if ( ! wt_rzp_ready() ) {
		return;
	}
	$began = microtime( true );
	foreach ( array( 'booking' => 'wt_rzp_settle_booking', 'evpass' => 'wt_rzp_settle_pass' ) as $type => $settle ) {
		foreach ( wt_rec_list( $type, array( 'status' => 'Pending payment' ), 'id DESC', 100 ) as $rec ) {
			$age = time() - (int) ( $rec['ts'] ?? 0 );
			// The first minute belongs to the customer's own browser. App bookings have no Razorpay order here.
			if ( empty( $rec['rzpOrder'] ) || 'Paid' === ( $rec['payStatus'] ?? '' ) || $age < 60 || $age > 2 * DAY_IN_SECONDS ) {
				continue;
			}
			$seen = 'wt_rzpchk_' . md5( $rec['id'] );
			if ( get_transient( $seen ) ) {
				continue;
			}
			if ( microtime( true ) - $began > 20 ) {
				return; // The rest is checked on the next run.
			}
			$pay = wt_rzp_captured( $rec['rzpOrder'] );
			if ( null === $pay ) {
				return; // Razorpay is unreachable: try again on the next run.
			}
			set_transient( $seen, 1, $age < HOUR_IN_SECONDS ? 4 * MINUTE_IN_SECONDS : HOUR_IN_SECONDS );
			if ( '' !== $pay ) {
				$settle( $rec['id'], $pay );
			}
		}
	}
}
add_action( 'wt_campaign_tick', 'wt_rzp_sweep', 5 );

/** Confirms a booking Razorpay says is paid. If its time was given away meanwhile, the desk is asked to sort it out. */
function wt_rzp_settle_booking( $id, $pay ) {
	$b0 = wt_rec_get( 'booking', $id );
	if ( ! $b0 ) {
		return null;
	}
	return wt_conn_locked(
		wt_slot_lock_key( $b0['city'] ?? '', $b0['date'] ?? '' ),
		function () use ( $id, $pay ) {
			$b = wt_rec_get( 'booking', $id );
			if ( ! $b || 'Pending payment' !== $b['status'] || 'Paid' === ( $b['payStatus'] ?? '' ) ) {
				return null;
			}
			$held  = time() - (int) ( $b['ts'] ?? 0 ) <= 1200; // Its time is still kept for this customer.
			$ahead = $b['date'] . ' ' . $b['start'] > wp_date( 'Y-m-d H:i' );
			$free  = $held || ! is_wp_error( wt_check_slot( $b['city'], $b['date'], $b['start'], (int) ( $b['mins'] ?? 60 ), $b['id'], true ) );
			if ( $ahead && $free ) {
				return wt_confirm_booking( $b, 'Online', $pay );
			}
			$b['payStatus'] = 'Paid';
			$b['payMode']   = 'Online';
			$b['payId']     = $pay;
			$b['payAt']     = wt_now_label();
			$b['payBy']     = 'Website (Razorpay)';
			$b['notes']     = trim( ( $b['notes'] ?? '' ) . ' Paid online, but this time is no longer free. Call the customer: reschedule, or cancel and refund.' );
			$b              = wt_take_points( $b );
			wt_rec_save( 'booking', $b );
			wt_email(
				wt_config()['settings']['notifyEmail'],
				'Paid, but the time is taken: booking ' . $b['id'],
				sprintf( "%s (%s) paid %s online for grooming %s on %s at %s, but the payment was confirmed late and that time is no longer free.\n\nPlease call the customer, then reschedule the booking, or cancel it and refund the payment in Razorpay (payment %s).", $b['name'], $b['phone'], wt_money( $b['total'] ), $b['id'], wt_fmt_date( $b['date'] ), $b['slot'], $pay )
			);
			return array( 'needsDesk' => true );
		}
	);
}

/** Confirms event passes Razorpay says are paid, once. */
function wt_rzp_settle_pass( $id, $pay ) {
	return wt_conn_locked(
		'EP' . $id,
		function () use ( $id, $pay ) {
			$p = wt_rec_get( 'evpass', $id );
			return $p && 'Pending payment' === $p['status'] ? wt_pass_confirm( $p, 'Online', $pay ) : null;
		}
	);
}
