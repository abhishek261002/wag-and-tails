<?php
/**
 * The coupons the apps list at checkout ("Show in app"), checked against real WooCommerce coupons.
 * Run:  docker compose -f infra/wp-staging/docker-compose.yml exec -T cli wp eval-file /staging/tests/app-coupons-test.php
 * Creates its own coupons (codes start with wtt-) and deletes them again.
 */

$failed = 0;
$check  = function ( $name, $ok, $got = null ) use ( &$failed ) {
	echo ( $ok ? 'PASS ' : 'FAIL ' ) . $name . ( $ok ? '' : '  got: ' . wp_json_encode( $got ) ) . "\n";
	$failed += $ok ? 0 : 1;
};

$made   = array();
$coupon = function ( $code, $props, $in_app = true ) use ( &$made ) {
	$old = wc_get_coupon_id_by_code( $code );
	if ( $old ) {
		wp_delete_post( $old, true );
	}
	$c = new WC_Coupon();
	$c->set_code( $code );
	foreach ( $props as $key => $value ) {
		$c->{"set_$key"}( $value );
	}
	if ( $in_app ) {
		$c->update_meta_data( '_wt_show_in_app', 'yes' );
	}
	$made[] = $c->save();
};

// A product that can be bought, and enough of it for a known subtotal.
$product = null;
foreach ( wc_get_products( array( 'type' => 'simple', 'status' => 'publish', 'limit' => 50 ) ) as $p ) {
	if ( $p->is_purchasable() && wt_store_qty( $p ) >= 2 && (float) $p->get_price() > 0 ) {
		$product = $p;
		break;
	}
}
if ( ! $product ) {
	echo "FAIL no purchasable simple product on this site\n";
	exit( 1 );
}
$subtotal = 2 * (float) $product->get_price();

$coupon( 'wtt-percent', array( 'discount_type' => 'percent', 'amount' => 10, 'description' => 'Ten off for app orders' ) );
$coupon( 'wtt-minimum', array( 'discount_type' => 'fixed_cart', 'amount' => 20, 'minimum_amount' => $subtotal + 633 ) );
$coupon( 'wtt-private', array( 'discount_type' => 'fixed_cart', 'amount' => 5 ), false );
$coupon( 'wtt-expired', array( 'discount_type' => 'fixed_cart', 'amount' => 5, 'date_expires' => time() - 2 * DAY_IN_SECONDS ) );
$coupon( 'wtt-usedup', array( 'discount_type' => 'fixed_cart', 'amount' => 5, 'usage_limit' => 1, 'usage_count' => 1 ) );
$coupon( 'wtt-staffonly', array( 'discount_type' => 'fixed_cart', 'amount' => 5, 'email_restrictions' => array( '*@staff.example' ) ) );
$coupon( 'wtt-otherproduct', array( 'discount_type' => 'fixed_product', 'amount' => 5, 'product_ids' => array( 999999 ) ) );
$coupon( 'wtt-freeship', array( 'discount_type' => 'fixed_cart', 'amount' => 0, 'free_shipping' => true ) );

$in = array(
	'items'    => array( array( 'product' => $product->get_id(), 'variation' => 0, 'qty' => 2 ) ),
	'customer' => array( 'name' => 'Coupon Test', 'phone' => '9000000199', 'email' => '' ),
	'address'  => array( 'line1' => '1 Test Road', 'city' => 'Lucknow', 'state' => 'Uttar Pradesh', 'pincode' => '226010' ),
);

$orders_before = count( wc_get_orders( array( 'limit' => -1, 'return' => 'ids', 'status' => 'any' ) ) );
$q             = wt_conn_store_quote( $in );
$check( 'quote works', ! is_wp_error( $q ), $q );
$offers = array();
foreach ( $q['offers'] as $o ) {
	if ( 0 === strpos( $o['code'], 'WTT-' ) ) {
		$offers[ $o['code'] ] = $o;
	}
}

$check( 'ticked coupon is listed and usable', ! empty( $offers['WTT-PERCENT']['eligible'] ), $offers );
$check( 'its saving is 10% of the cart', abs( ( $offers['WTT-PERCENT']['discount'] ?? 0 ) - round( $subtotal * 0.1, 2 ) ) < 0.01, $offers['WTT-PERCENT'] ?? null );
$check( 'its description is sent', 'Ten off for app orders' === ( $offers['WTT-PERCENT']['description'] ?? '' ), $offers['WTT-PERCENT'] ?? null );
$m = $offers['WTT-MINIMUM'] ?? array();
$check( 'below the minimum: listed, locked, says how much more', isset( $m['eligible'] ) && ! $m['eligible'] && abs( $m['shortBy'] - 633 ) < 0.01 && 0 === $m['discount'], $m );
$check( 'unticked coupon is not listed', ! isset( $offers['WTT-PRIVATE'] ), $offers );
$check( 'expired coupon is not listed', ! isset( $offers['WTT-EXPIRED'] ), $offers );
$check( 'used-up coupon is not listed', ! isset( $offers['WTT-USEDUP'] ), $offers );
$check( 'email-limited coupon is not listed for others', ! isset( $offers['WTT-STAFFONLY'] ), $offers );
$o = $offers['WTT-OTHERPRODUCT'] ?? array();
$check( 'coupon for other products is locked with a reason', isset( $o['eligible'] ) && ! $o['eligible'] && '' !== $o['reason'], $o );
$check( 'free delivery coupon is usable', ! empty( $offers['WTT-FREESHIP']['eligible'] ) && true === $offers['WTT-FREESHIP']['freeShipping'], $offers['WTT-FREESHIP'] ?? null );
$list = array_values( $offers );
$check( 'usable coupons come first', $list && $list[0]['eligible'] && ! end( $list )['eligible'], wp_list_pluck( $list, 'eligible', 'code' ) );
$check( 'listing coupons does not change the price', 0 == $q['discount'] && abs( $q['subtotal'] - $subtotal ) < 0.01, $q ); // phpcs:ignore

// What is shown as usable must be what the shop actually gives.
$applied = wt_conn_store_quote( $in + array( 'coupon' => 'WTT-PERCENT' ) );
$check( 'applying the listed code gives the listed saving', '' === $applied['couponError'] && abs( $applied['discount'] - $offers['WTT-PERCENT']['discount'] ) < 0.01, $applied );
$check( 'each line also carries its price before the coupon', abs( array_sum( wp_list_pluck( $applied['lines'], 'subtotal' ) ) - $applied['subtotal'] ) < 0.01 && abs( array_sum( wp_list_pluck( $applied['lines'], 'total' ) ) - ( $applied['subtotal'] - $applied['discount'] ) ) < 0.01, $applied['lines'] );
$check( 'the list is the same with a coupon applied', count( $applied['offers'] ) === count( $q['offers'] ), $applied['offers'] );
$private = wt_conn_store_quote( $in + array( 'coupon' => 'wtt-private' ) );
$check( 'an unlisted code can still be typed in', '' === $private['couponError'] && 5 == $private['discount'], $private ); // phpcs:ignore
$short = wt_conn_store_quote( $in + array( 'coupon' => 'wtt-minimum' ) );
$check( 'a locked code is refused when typed', '' !== $short['couponError'] && 0 == $short['discount'], $short ); // phpcs:ignore
$check( 'the refusal is plain text, without HTML codes', ! preg_match( '/&#?\w+;|<\w/', $short['couponError'] ), $short['couponError'] );

$partner = wt_conn_store_quote( $in + array( 'partner' => true ) );
$check( 'partners get no coupon list', array() === $partner['offers'], $partner );

$check( 'quotes leave no orders behind', count( wc_get_orders( array( 'limit' => -1, 'return' => 'ids', 'status' => 'any' ) ) ) === $orders_before );
$check( 'quotes do not use up a coupon', 0 === ( new WC_Coupon( 'wtt-percent' ) )->get_usage_count() );

// Checking prices must never use a limited coupon up, and only a real order counts.
$coupon( 'wtt-probe', array( 'discount_type' => 'fixed_cart', 'amount' => 5, 'usage_limit' => 2 ) );
$uses = function () {
	return ( new WC_Coupon( 'wtt-probe' ) )->get_usage_count();
};
for ( $i = 0; $i < 4; $i++ ) {
	$q = wt_conn_store_quote( $in + array( 'coupon' => 'wtt-probe' ) );
}
$check( 'a limited coupon survives repeated price checks', '' === $q['couponError'] && 0 === $uses(), array( $q['couponError'], $uses() ) );
$order_in = $in + array( 'coupon' => 'wtt-probe', 'payment' => 'online' );
$moved    = wt_conn_store_create( $order_in + array( 'appOrderId' => wp_generate_uuid4(), 'expectedTotal' => 1 ) );
$check( 'an order refused for a changed price does not count', is_wp_error( $moved ) && 'wt_price' === $moved->get_error_code() && 0 === $uses(), $uses() );
$placed = wt_conn_store_create( $order_in + array( 'appOrderId' => wp_generate_uuid4() ) );
$check( 'a placed order counts once', ! is_wp_error( $placed ) && 1 === $uses(), is_wp_error( $placed ) ? $placed->get_error_message() : $uses() );
if ( ! is_wp_error( $placed ) ) {
	wc_get_order( $placed['id'] )->update_status( 'cancelled' );
	$check( 'cancelling that order gives the use back', 0 === $uses(), $uses() );
	wc_get_order( $placed['id'] )->delete( true );
}

// The tick box on the coupon screen saves and clears the setting.
$c             = new WC_Coupon( 'wtt-private' );
$_POST['_wt_show_in_app'] = 'yes';
do_action( 'woocommerce_coupon_options_save', $c->get_id(), $c );
$check( 'ticking the box saves it', 'yes' === get_post_meta( $c->get_id(), '_wt_show_in_app', true ) );
unset( $_POST['_wt_show_in_app'] );
do_action( 'woocommerce_coupon_options_save', $c->get_id(), new WC_Coupon( $c->get_id() ) );
$check( 'unticking the box clears it', 'no' === get_post_meta( $c->get_id(), '_wt_show_in_app', true ) );

foreach ( $made as $id ) {
	wp_delete_post( $id, true );
}
echo $failed ? "$failed check(s) failed\n" : "All app coupon checks passed\n";
exit( $failed ? 1 : 0 );
