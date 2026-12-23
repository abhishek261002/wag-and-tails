<?php
/**
 * "Delete my account": the button in My account, the message from the app when someone deletes there, and the public
 * page Google Play asks for (it explains how to delete, for people who no longer have the app).
 *
 * The person's details, pets, saved addresses, points and login go. Past bookings, orders and complaints stay: they are
 * business records (tax, refunds) and the desk needs them.
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Remove what the website keeps about a customer. Safe to run twice. */
function wt_customer_erase( $phone ) {
	global $wpdb;
	$phone = wt_phone( $phone );
	if ( ! wt_valid_mobile( $phone ) ) {
		return wt_err( 'Enter a valid 10-digit mobile number.' );
	}
	$refs = $wpdb->get_results( $wpdb->prepare( 'SELECT type, ref FROM ' . wt_table() . " WHERE phone = %s AND type IN ('cprof','customer','insurance','lead','call')", $phone ), ARRAY_A ); // phpcs:ignore
	foreach ( (array) $refs as $r ) {
		wt_rec_delete( $r['type'], $r['ref'] );
	}
	wt_rec_delete( 'cprof', wt_profile_ref( $phone ) );
	// The points ledger stays, at zero: otherwise deleting and signing up again would give the welcome points each time.
	$bal = wt_points_balance( $phone );
	if ( $bal > 0 ) {
		wt_points_add( $phone, -$bal, 'Account deleted', '' );
	}
	$u = wt_user_by_phone( $phone );
	$u = $u ? $u : get_user_by( 'login', $phone );
	if ( $u && ! user_can( $u, 'manage_options' ) && ! user_can( $u, 'wt_desk' ) && ! user_can( $u, 'edit_posts' ) ) {
		require_once ABSPATH . 'wp-admin/includes/user.php';
		wp_delete_user( $u->ID );
	}
	return array( 'ok' => true );
}

/** The app says its customer deleted the account. */
function wt_conn_customer_delete( $in ) {
	return wt_customer_erase( $in['phone'] ?? '' );
}

/** My account, "Delete my account". */
function wt_api_me_delete( $in ) {
	$uid   = get_current_user_id();
	$phone = wt_user_phone( $uid );
	if ( 'DELETE' !== strtoupper( trim( (string) ( $in['confirm'] ?? '' ) ) ) ) {
		return wt_err( 'Type DELETE to confirm.' );
	}
	if ( ! $phone ) {
		return wt_err( 'Your account has no mobile number. Contact us and we will delete it for you.' );
	}
	foreach ( wt_rec_list( 'booking', array( 'phone' => $phone, 'status' => array( 'Confirmed', 'Rescheduled' ) ), 'skey DESC', 50 ) as $b ) {
		if ( (string) ( $b['date'] ?? '' ) >= wt_today() ) {
			return wt_err( 'You still have a booking coming up. Cancel it first, then delete your account.', 'wt_busy', 409 );
		}
	}
	if ( function_exists( 'wc_get_orders' ) && wc_get_orders( array( 'customer' => $uid, 'status' => array( 'processing', 'on-hold' ), 'limit' => 1, 'return' => 'ids' ) ) ) {
		return wt_err( 'You still have a store order on its way. Wait until it is delivered or cancel it, then delete your account.', 'wt_busy', 409 );
	}
	// The same person's app account goes first: it refuses while a visit or delivery is under way.
	if ( function_exists( 'wt_apps_on' ) && wt_apps_on() ) {
		$r = wt_apps_call( 'POST', 'connector/customer/delete', array(), array( 'phone' => $phone ) );
		if ( is_wp_error( $r ) ) {
			return $r;
		}
	}
	$r = wt_customer_erase( $phone );
	if ( is_wp_error( $r ) ) {
		return $r;
	}
	wp_logout();
	return array( 'ok' => true );
}

add_action(
	'rest_api_init',
	function () {
		register_rest_route( 'wt/v1', '/me/delete', array( 'methods' => 'POST', 'permission_callback' => 'wt_can_customer', 'callback' => wt_rest( 'wt_api_me_delete' ) ) );
		register_rest_route( 'wt/v1', '/connector/customer/delete', array( 'methods' => 'POST', 'permission_callback' => 'wt_conn_auth', 'callback' => wt_rest( 'wt_conn_customer_delete' ) ) );
	}
);

/* ---------- the public page ---------- */

add_shortcode(
	'wt_delete_account',
	function () {
		$link = esc_url( wt_app_url( 'account' ) );
		return '<p>You can delete your Wag &amp; Tails account at any time. It is removed straight away and cannot be brought back.</p>
<h2>In the app</h2>
<ol><li>Open the Wag &amp; Tails app and go to <strong>Account</strong>.</li><li>Tap <strong>Delete my account</strong>.</li><li>Type DELETE and confirm.</li></ol>
<h2>On this website</h2>
<ol><li><a href="' . $link . '">Sign in to My account</a> with your mobile number.</li><li>At the bottom of the page, open <strong>Delete my account</strong>.</li><li>Type DELETE and confirm.</li></ol>
<h2>If you cannot sign in</h2>
<p>Email <a href="mailto:info@wagandtails.in?subject=Delete%20my%20account">info@wagandtails.in</a> from your registered email, or with your registered mobile number. We will confirm it is you and delete the account.</p>
<h2>What is deleted</h2>
<p>Your name, mobile number, email, photos, saved addresses, pets and their health records, messages, notifications, reward points and login.</p>
<h2>What we keep</h2>
<p>Records of past bookings, orders, payments and complaints, which we need for tax, refunds and the law. They are not used for anything else.</p>
<p>If a visit or a delivery is still under way, finish or cancel it first.</p>';
	}
);

/** Make the page once, at /delete-account/. If the team deletes or renames it later, it is left alone. */
add_action(
	'init',
	function () {
		if ( get_option( 'wt_delete_page_id' ) ) {
			return;
		}
		$page = get_page_by_path( 'delete-account' );
		$id   = $page ? $page->ID : wp_insert_post(
			array(
				'post_title'   => 'Delete your account',
				'post_name'    => 'delete-account',
				'post_status'  => 'publish',
				'post_type'    => 'page',
				'post_content' => '<!-- wp:shortcode -->[wt_delete_account]<!-- /wp:shortcode -->',
			)
		);
		if ( $id && ! is_wp_error( $id ) ) {
			update_option( 'wt_delete_page_id', (int) $id );
		}
	},
	20
);
