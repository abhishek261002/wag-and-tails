<?php
/**
 * My account: the customer's own booking page on the website.
 *
 * The booking itself is a website record. What happens around it (the groomer, the live job, the cancellation and refund
 * rules) is done by the apps' backend, so the same rules apply on the website and in the app. This file only checks that the
 * logged-in customer owns the booking and passes their phone number on, signed, to the backend.
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** The booking, if it belongs to the logged-in customer. */
function wt_me_booking( $ref ) {
	$b     = wt_rec_get( 'booking', sanitize_text_field( (string) $ref ) );
	$phone = wt_user_phone( get_current_user_id() );
	if ( ! $b || ! $phone || wt_phone( $b['phone'] ?? '' ) !== $phone ) {
		return wt_err( 'Booking not found.', 'wt_404', 404 );
	}
	return $b;
}

/** One signed call to the backend about this customer's booking. A booking the backend does not know yet is "no live details". */
function wt_me_call( $b, $method, $path, $extra = array() ) {
	if ( ! function_exists( 'wt_apps_on' ) || ! wt_apps_on() ) {
		return wt_err( 'This is not available right now. Please contact us.', 'wt_apps_off', 503 );
	}
	$args = array_merge( array( 'ref' => $b['id'], 'phone' => $b['phone'] ), $extra );
	return 'GET' === $method ? wt_apps_call( 'GET', $path, $args ) : wt_apps_call( 'POST', $path, array(), $args );
}

/** The booking, plus the live card (groomer, steps, codes, map link, refund) when the apps know it. */
function wt_api_me_booking( $in ) {
	$b = wt_me_booking( $in['ref'] ?? '' );
	if ( is_wp_error( $b ) ) {
		return $b;
	}
	$live = wt_me_call( $b, 'GET', 'connector/customer/booking' );
	return array(
		'booking' => wt_booking_for_customer( $b ),
		'live'    => is_wp_error( $live ) ? null : $live,
		'cancelHours' => (float) ( function_exists( 'wt_apps_settings' ) ? wt_apps_settings()['cancelHours'] : 3 ),
	);
}

function wt_api_me_booking_quote( $in ) {
	$b = wt_me_booking( $in['ref'] ?? '' );
	return is_wp_error( $b ) ? $b : wt_me_call( $b, 'GET', 'connector/customer/booking/quote' );
}

function wt_api_me_booking_cancel( $in ) {
	$b = wt_me_booking( $in['ref'] ?? '' );
	if ( is_wp_error( $b ) ) {
		return $b;
	}
	$reason = mb_substr( sanitize_text_field( (string) ( $in['reason'] ?? '' ) ), 0, 200 );
	if ( mb_strlen( trim( $reason ) ) < 2 ) {
		return wt_err( 'Please tell us why you are cancelling.' );
	}
	return wt_me_call( $b, 'POST', 'connector/customer/booking/cancel', array( 'reason' => $reason ) );
}

function wt_api_me_booking_move( $in ) {
	$b = wt_me_booking( $in['ref'] ?? '' );
	if ( is_wp_error( $b ) ) {
		return $b;
	}
	$date  = wt_ymd( $in['date'] ?? '', '' );
	$start = wt_str( $in, 'start', 5 );
	if ( ! $date || ! preg_match( '/^\d{1,2}:\d{2}$/', $start ) ) {
		return wt_err( 'Choose a new date and time.' );
	}
	return wt_me_call( $b, 'POST', 'connector/customer/booking/move', array( 'date' => $date, 'start' => $start, 'reason' => wt_str( $in, 'reason', 200 ) ) );
}

function wt_api_me_booking_review( $in ) {
	$b = wt_me_booking( $in['ref'] ?? '' );
	if ( is_wp_error( $b ) ) {
		return $b;
	}
	$rating = (int) ( $in['rating'] ?? 0 );
	if ( $rating < 1 || $rating > 5 ) {
		return wt_err( 'Choose 1 to 5 stars.' );
	}
	$out = wt_me_call( $b, 'POST', 'connector/customer/booking/review', array( 'rating' => $rating, 'comment' => mb_substr( sanitize_textarea_field( (string) ( $in['comment'] ?? '' ) ), 0, 500 ) ) );
	if ( ! is_wp_error( $out ) ) {
		// The website's own review record, so the desk's "Leave a review" nudge stops for this booking.
		$fresh = wt_rec_get( 'booking', $b['id'] );
		if ( $fresh ) {
			if ( empty( $fresh['reviewAt'] ) ) {
				$fresh['reviewAt'] = wt_now_label();
				$fresh['reviewBy'] = 'Customer (website)';
			}
			wt_feedback_store( $fresh, $rating, mb_substr( sanitize_textarea_field( (string) ( $in['comment'] ?? '' ) ), 0, 500 ) );
		}
	}
	return $out;
}
