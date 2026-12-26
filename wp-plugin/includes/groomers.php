<?php
/**
 * Groomer profiles and groomer assignment (v1.19).
 *
 * A groomer has a home location (map link) and a working radius. When the desk opens "Assign groomer"
 * on a booking, groomers of the booking's city are suggested, nearest first, with those whose radius
 * covers the booking marked "In range". Assigning sends the groomer a WhatsApp lead that shows only
 * the customer's first name, area + pincode, breed and price; full details come from the office.
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const WT_OFFICE_PHONE = '+916393616359';

/** Pull "lat,lng" out of a Google Maps link. Short links are followed (cached for a month). */
function wt_coords_from_url( $url ) {
	$url = trim( (string) $url );
	if ( '' === $url ) {
		return null;
	}
	if ( preg_match( '/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/', $url, $m ) ) {
		return array( (float) $m[1], (float) $m[2] );
	}
	$pats = array( '/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/', '/@(-?\d+\.\d+),(-?\d+\.\d+)/', '/[?&](?:q|query|ll|destination|center)=(?:loc:)?(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i', '/\/place\/(-?\d+\.\d+),(-?\d+\.\d+)/', '/\/search\/(-?\d+\.\d+),\+?(-?\d+\.\d+)/' );
	foreach ( $pats as $p ) {
		if ( preg_match( $p, $url, $m ) && abs( (float) $m[1] ) <= 90 && abs( (float) $m[2] ) <= 180 ) {
			return array( (float) $m[1], (float) $m[2] );
		}
	}
	$host = wp_parse_url( $url, PHP_URL_HOST );
	if ( ! $host || ! preg_match( '/(^|\.)(goo\.gl|maps\.app\.goo\.gl|g\.co|google\.[a-z.]+)$/i', $host ) ) {
		return null;
	}
	$key    = 'wt_geo_' . md5( $url );
	$cached = get_transient( $key );
	if ( false !== $cached ) {
		return $cached ? $cached : null;
	}
	$found = null;
	$next  = $url;
	for ( $i = 0; $i < 4 && $next; $i++ ) {
		$res = wp_remote_get( $next, array( 'redirection' => 0, 'timeout' => 6, 'limit_response_size' => 200000, 'user-agent' => 'Mozilla/5.0' ) );
		if ( is_wp_error( $res ) ) {
			break;
		}
		$loc = wp_remote_retrieve_header( $res, 'location' );
		$try = $loc ? $loc : wp_remote_retrieve_body( $res );
		foreach ( $pats as $p ) {
			if ( preg_match( $p, (string) $try, $m ) ) {
				$found = array( (float) $m[1], (float) $m[2] );
				break 2;
			}
		}
		$next = $loc ? ( 0 === strpos( $loc, 'http' ) ? $loc : 'https://' . $host . $loc ) : '';
	}
	set_transient( $key, $found ? $found : 0, $found ? MONTH_IN_SECONDS : DAY_IN_SECONDS );
	return $found;
}

function wt_km( $a, $b ) {
	$r    = 6371;
	$dlat = deg2rad( $b[0] - $a[0] );
	$dlng = deg2rad( $b[1] - $a[1] );
	$h    = sin( $dlat / 2 ) ** 2 + cos( deg2rad( $a[0] ) ) * cos( deg2rad( $b[0] ) ) * sin( $dlng / 2 ) ** 2;
	return 2 * $r * asin( min( 1, sqrt( $h ) ) );
}

function wt_booking_coords( $b ) {
	if ( isset( $b['lat'], $b['lng'] ) && is_numeric( $b['lat'] ) && is_numeric( $b['lng'] ) ) {
		return array( (float) $b['lat'], (float) $b['lng'] );
	}
	return ! empty( $b['mapLink'] ) ? wt_coords_from_url( $b['mapLink'] ) : null;
}

function wt_mask_aadhaar( $a ) {
	$d = preg_replace( '/\D/', '', (string) $a );
	return $d ? 'XXXX XXXX ' . substr( $d, -4 ) : '';
}

/** Groomer as the browser sees it. Staff get the Aadhaar number masked. */
function wt_groomer_out( $g ) {
	$g['aadhaarMasked'] = wt_mask_aadhaar( $g['aadhaar'] ?? '' );
	if ( ! current_user_can( 'manage_options' ) ) {
		unset( $g['aadhaar'] );
	}
	return $g;
}

function wt_groomers_all( $city = '' ) {
	$where = $city && 'all' !== $city ? array( 'city' => $city ) : array();
	$list  = wt_rec_list( 'groomer', $where, 'id ASC', 500 );
	usort(
		$list,
		function ( $a, $b ) {
			return strcasecmp( $a['name'] ?? '', $b['name'] ?? '' );
		}
	);
	return $list;
}

function wt_api_groomers( $in ) {
	$scope = wt_desk_city();
	$city  = sanitize_text_field( $in['city'] ?? '' );
	if ( 'all' !== $scope ) {
		$city = $scope;
	}
	$list = wt_groomers_all( $city );
	// Bookings assigned in the next 30 days, for the "upcoming jobs" count.
	$count = array();
	foreach ( wt_rec_list( 'booking', array( 'status' => array( 'Confirmed', 'Rescheduled' ) ), 'skey ASC', 2000 ) as $b ) {
		if ( ! empty( $b['groomerId'] ) && ( $b['date'] ?? '' ) >= wt_today() ) {
			$count[ $b['groomerId'] ] = ( $count[ $b['groomerId'] ] ?? 0 ) + 1;
		}
	}
	return array(
		'list' => array_map(
			function ( $g ) use ( $count ) {
				$g['upcoming'] = $count[ $g['id'] ] ?? 0;
				return wt_groomer_out( $g );
			},
			$list
		),
		'office' => WT_OFFICE_PHONE,
	);
}

function wt_api_groomer_save( $in ) {
	$id  = sanitize_text_field( $in['id'] ?? '' );
	$old = $id ? wt_rec_get( 'groomer', $id ) : null;
	if ( $id && ! $old ) {
		return wt_err( 'Groomer not found.', 'wt_404', 404 );
	}
	$scope = wt_desk_city();
	if ( $old && 'all' !== $scope && $old['city'] !== $scope ) {
		return wt_err( 'This groomer belongs to another city.', 'wt_forbidden', 403 );
	}
	if ( ! empty( $in['delete'] ) ) {
		if ( ! current_user_can( 'manage_options' ) ) {
			return wt_err( 'Only an admin can delete a groomer. Mark them inactive instead.', 'wt_forbidden', 403 );
		}
		wt_rec_delete( 'groomer', $id );
		return array( 'ok' => true );
	}
	$name  = sanitize_text_field( $in['name'] ?? '' );
	$phone = wt_phone( $in['phone'] ?? '' );
	$city  = 'all' !== $scope ? $scope : sanitize_text_field( $in['city'] ?? '' );
	if ( strlen( $name ) < 2 ) {
		return wt_err( 'Enter the groomer\'s name.' );
	}
	if ( ! wt_valid_mobile( $phone ) ) {
		return wt_err( 'Enter a valid 10-digit mobile number.' );
	}
	if ( ! wt_city( $city ) ) {
		return wt_err( 'Choose the groomer\'s city.' );
	}
	$aad_in = preg_replace( '/\D/', '', (string) ( $in['aadhaar'] ?? '' ) );
	$aad    = '' === $aad_in && $old ? ( $old['aadhaar'] ?? '' ) : $aad_in;
	if ( '' !== $aad && ! preg_match( '/^[2-9]\d{11}$/', $aad ) ) {
		return wt_err( 'Aadhaar number must be 12 digits.' );
	}
	foreach ( wt_rec_list( 'groomer', array( 'phone' => $phone ), 'id ASC', 5 ) as $dup ) {
		if ( $dup['id'] !== $id ) {
			return wt_err( 'Another groomer (' . $dup['name'] . ') already has this mobile number.' );
		}
	}
	$map    = esc_url_raw( trim( (string) ( $in['mapLink'] ?? '' ) ) );
	$coords = $map ? wt_coords_from_url( $map ) : null;
	if ( ! $coords && isset( $in['lat'], $in['lng'] ) && is_numeric( $in['lat'] ) && is_numeric( $in['lng'] ) ) {
		$coords = array( (float) $in['lat'], (float) $in['lng'] );
	}
	$g = array_merge(
		(array) $old,
		array(
			'name'    => $name,
			'phone'   => $phone,
			'aadhaar' => $aad,
			'address' => sanitize_textarea_field( $in['address'] ?? '' ),
			'pincode' => preg_replace( '/\D/', '', (string) ( $in['pincode'] ?? '' ) ),
			'city'    => $city,
			'mapLink' => $map,
			'lat'     => $coords ? round( $coords[0], 6 ) : null,
			'lng'     => $coords ? round( $coords[1], 6 ) : null,
			'radius'  => max( 1, min( 100, (float) ( $in['radius'] ?? 8 ) ) ),
			'status'  => empty( $in['inactive'] ) ? 'Active' : 'Inactive',
			'notes'   => sanitize_textarea_field( $in['notes'] ?? '' ),
			'updatedBy' => wt_desk_name(),
		)
	);
	if ( $old ) {
		wt_rec_save( 'groomer', $g );
	} else {
		$g['addedBy'] = wt_desk_name();
		$g            = wt_rec_insert( 'groomer', $g, 'GR' );
	}
	return array( 'groomer' => wt_groomer_out( $g ), 'located' => (bool) $coords );
}

/** Suggested groomers for a booking: same city, nearest first, in-range and free first. */
function wt_api_groomer_suggest( $in ) {
	$b = wt_rec_get( 'booking', sanitize_text_field( $in['ref'] ?? '' ) );
	if ( ! $b || ! wt_desk_can_see( $b ) ) {
		return wt_err( 'Booking not found.', 'wt_404', 404 );
	}
	$bc   = wt_booking_coords( $b );
	$cfg  = wt_config();
	$gap  = wt_slot_settings( $cfg, wt_city( $b['city'], $cfg ) )['buffer'];
	$mine = wt_booking_span( $b, $cfg );
	$busy = array();
	foreach ( wt_rec_list( 'booking', array( 'date' => $b['date'], 'status' => array( 'Confirmed', 'Rescheduled' ) ), 'skey ASC', 500 ) as $o ) {
		if ( $o['id'] === $b['id'] || empty( $o['groomerId'] ) || ( $o['date'] ?? '' ) !== $b['date'] ) {
			continue;
		}
		$sp = wt_booking_span( $o, $cfg );
		$clash = $mine && $sp && $mine[0] < $sp[0] + $sp[1] + $gap && $sp[0] < $mine[0] + $mine[1] + $gap;
		$busy[ $o['groomerId'] ][] = array( 'id' => $o['id'], 'slot' => $o['slot'] ?? '', 'clash' => $clash );
	}
	$out = array();
	foreach ( wt_groomers_all( $b['city'] ) as $g ) {
		$km      = ( $bc && isset( $g['lat'] ) && is_numeric( $g['lat'] ) ) ? wt_km( $bc, array( (float) $g['lat'], (float) $g['lng'] ) ) : null;
		$jobs    = $busy[ $g['id'] ] ?? array();
		$clash   = (bool) array_filter( $jobs, function ( $j ) { return $j['clash']; } ); // phpcs:ignore
		$pinsame = ! empty( $g['pincode'] ) && ! empty( $b['pincode'] ) && $g['pincode'] === preg_replace( '/\D/', '', $b['pincode'] );
		$out[]   = array(
			'id'       => $g['id'],
			'name'     => $g['name'],
			'phone'    => $g['phone'],
			'active'   => 'Inactive' !== ( $g['status'] ?? 'Active' ),
			'radius'   => (float) ( $g['radius'] ?? 0 ),
			'km'       => null === $km ? null : round( $km, 1 ),
			'inRange'  => null === $km ? $pinsame : $km <= (float) ( $g['radius'] ?? 0 ),
			'samePin'  => $pinsame,
			'dayJobs'  => array_map( function ( $j ) { return $j['slot'] . ' (' . $j['id'] . ')'; }, $jobs ), // phpcs:ignore
			'clash'    => $clash,
			'located'  => isset( $g['lat'] ) && is_numeric( $g['lat'] ),
			'area'     => trim( ( $g['address'] ?? '' ) ),
		);
	}
	usort(
		$out,
		function ( $x, $y ) {
			$sx = ( $x['active'] ? 0 : 8 ) + ( $x['clash'] ? 4 : 0 ) + ( $x['inRange'] ? 0 : 2 );
			$sy = ( $y['active'] ? 0 : 8 ) + ( $y['clash'] ? 4 : 0 ) + ( $y['inRange'] ? 0 : 2 );
			if ( $sx !== $sy ) {
				return $sx - $sy;
			}
			return ( $x['km'] ?? 9999 ) <=> ( $y['km'] ?? 9999 );
		}
	);
	return array(
		'booking'  => array( 'id' => $b['id'], 'located' => (bool) $bc, 'groomerId' => $b['groomerId'] ?? '' ),
		'list'     => $out,
		'message'  => wt_groomer_lead_text( $b ),
		'office'   => WT_OFFICE_PHONE,
	);
}

/** Area for the groomer: the part of the address after the flat / house, plus pincode. */
function wt_booking_area( $b ) {
	$addr  = trim( (string) ( $b['address'] ?? '' ) );
	$parts = array_values( array_filter( array_map( 'trim', explode( ',', $addr ) ) ) );
	// Drop the first part when it looks like a flat/house number so the groomer gets the locality only.
	if ( count( $parts ) > 1 && preg_match( '/\d|flat|house|h\.?no|plot|apt|floor|tower|block|wing|room/i', $parts[0] ) ) {
		array_shift( $parts );
	}
	$area = implode( ', ', array_slice( $parts, -2 ) );
	$area = preg_replace( '/\b(flat|house|h\.?\s?no\.?|plot|room)\s*[\w\/-]*\d[\w\/-]*/i', '', $area );
	$area = trim( preg_replace( '/\s{2,}|^,\s*|,\s*,/', ' ', $area ), ' ,' );
	$pin  = preg_replace( '/\D/', '', (string) ( $b['pincode'] ?? '' ) );
	$area = $area ? $area : wt_city_name( $b['city'] ?? '' );
	return $pin && false === strpos( $area, $pin ) ? $area . ' - ' . $pin : $area;
}

function wt_groomer_lead_params( $b ) {
	$breed = trim( ( $b['breed'] ?? '' ) . ( ! empty( $b['petType'] ) ? ' (' . $b['petType'] . ')' : '' ) );
	return array( wt_first( $b['name'] ?? '' ), wt_booking_area( $b ), $breed, wt_money( $b['total'] ?? 0 ) );
}

function wt_groomer_lead_text( $b ) {
	$p = wt_groomer_lead_params( $b );
	return "New Grooming Lead from Wag & Tails 🐾\n\nCustomer: {$p[0]}\nArea: {$p[1]}\nBreed: {$p[2]}\nPrice: {$p[3]}\n\nPlease call or message us on " . WT_OFFICE_PHONE . " for the booking details. For customer contact details, call us.";
}

/** Assign (or remove) the groomer on a booking and send the groomer the WhatsApp lead. */
function wt_api_groomer_assign( $in ) {
	$b = wt_rec_get( 'booking', sanitize_text_field( $in['ref'] ?? '' ) );
	if ( ! $b || ! wt_desk_can_see( $b ) ) {
		return wt_err( 'Booking not found.', 'wt_404', 404 );
	}
	if ( ! in_array( $b['status'], array( 'Confirmed', 'Rescheduled' ), true ) ) {
		return wt_err( 'Groomers can only be assigned to confirmed bookings.' );
	}
	$gid = sanitize_text_field( $in['groomerId'] ?? '' );
	$g   = $gid ? wt_rec_get( 'groomer', $gid ) : null;
	if ( $gid && ! $g ) {
		return wt_err( 'Groomer not found.', 'wt_404', 404 );
	}
	// The same groomer cannot be at two customers at once, and needs the city's travel time in between.
	if ( $g && ( $b['groomerId'] ?? '' ) !== $g['id'] ) {
		$cfg  = wt_config();
		$gap  = wt_slot_settings( $cfg, wt_city( $b['city'], $cfg ) )['buffer'];
		$mine = wt_booking_span( $b, $cfg );
		foreach ( wt_rec_list( 'booking', array( 'date' => $b['date'], 'status' => array( 'Confirmed', 'Rescheduled' ) ), 'skey ASC', 500 ) as $o ) {
			$sp = $o['id'] !== $b['id'] && ( $o['groomerId'] ?? '' ) === $g['id'] && $o['date'] === $b['date'] ? wt_booking_span( $o, $cfg ) : null;
			if ( $mine && $sp && $mine[0] < $sp[0] + $sp[1] + $gap && $sp[0] < $mine[0] + $mine[1] + $gap ) {
				return wt_err( $g['name'] . ' has ' . $o['id'] . ' at ' . wt_min_to_label( $sp[0] ) . ' and is free from ' . wt_min_to_label( $sp[0] + $sp[1] + $gap ) . ' (' . $gap . ' minutes to travel). Choose another groomer, or move the booking.', 'wt_busy', 409 );
			}
		}
	}
	// A partner in the app and a WhatsApp groomer must never both go: a booking has one or the other.
	if ( $g && wt_job_partner( $b ) ) {
		return wt_err( wt_job_partner( $b ) . ' already has this booking in the partner app. Remove them first (Change groomer), then assign your own groomer.', 'wt_busy', 409 );
	}
	if ( function_exists( 'wt_apps_on' ) && wt_apps_on() ) {
		$held = wt_apps_call( 'POST', 'connector/desk/groomer', array(), array( 'ref' => $b['id'], 'name' => $g ? $g['name'] : '' ) );
		if ( $g && is_wp_error( $held ) && 'wt_apps_409' === $held->get_error_code() ) {
			return $held; // a partner accepted it a moment ago
		}
		// Any other answer (apps server down, booking not there yet): the saved booking tells it a little later.
	}
	// The apps may write the job progress at the same moment, so save on top of the newest copy.
	for ( $i = 0; $i < 4; $i++ ) {
		$b     = wt_rec_get( 'booking', $b['id'] );
		$b     = wt_groomer_set( $b, $g, ! isset( $in['notify'] ) || ! empty( $in['notify'] ) );
		$saved = wt_rec_save( 'booking', $b, true );
		if ( ! is_wp_error( $saved ) ) {
			break;
		}
	}
	if ( is_wp_error( $saved ) ) {
		if ( $g && function_exists( 'wt_apps_on' ) && wt_apps_on() ) {
			wt_apps_call( 'POST', 'connector/desk/groomer', array(), array( 'ref' => $b['id'], 'name' => '' ) ); // not saved: partners may have it
		}
		return $saved;
	}
	$sent = $g && ( ! isset( $in['notify'] ) || ! empty( $in['notify'] ) );
	if ( $sent ) {
		wt_whatsapp( $g['phone'], 'groomer_lead', wt_groomer_lead_params( $saved ), wt_groomer_lead_text( $saved ) );
	}
	return array( 'booking' => $saved, 'sent' => (bool) $sent ) + ( $g ? array( 'message' => wt_groomer_lead_text( $saved ) ) : array() );
}

/** The app partner who has this booking right now, or ''. */
function wt_job_partner( $b ) {
	$j = is_array( $b['job'] ?? null ) ? $b['job'] : array();
	return in_array( $j['status'] ?? '', array( 'assigned', 'on_the_way', 'arrived', 'in_progress' ), true ) && ! empty( $j['partner'] ) ? (string) ( $j['partner']['name'] ? $j['partner']['name'] : 'A partner' ) : '';
}

/** Put a groomer on a booking (or take them off when $g is null) and write it in the log. */
function wt_groomer_set( $b, $g, $told ) {
	$prev = $b['groomerName'] ?? '';
	$b['groomerLog']   = (array) ( $b['groomerLog'] ?? array() );
	if ( ! $g ) {
		$b['groomerLog'][] = array( 'at' => wt_now_label(), 'by' => wt_desk_name(), 'what' => 'Removed ' . $prev );
		unset( $b['groomerId'], $b['groomerName'], $b['groomerPhone'], $b['assignedAt'], $b['assignedBy'], $b['groomerMsg'] );
		return $b;
	}
	$b['groomerId']    = $g['id'];
	$b['groomerName']  = $g['name'];
	$b['groomerPhone'] = $g['phone'];
	$b['assignedAt']   = wt_now_label();
	$b['assignedBy']   = wt_desk_name();
	$b['groomerLog'][] = array( 'at' => $b['assignedAt'], 'by' => $b['assignedBy'], 'what' => ( $prev && $prev !== $g['name'] ? 'Changed from ' . $prev . ' to ' : 'Assigned ' ) . $g['name'] );
	if ( $told ) {
		$b['groomerMsg'] = wt_now_label();
	}
	return $b;
}

add_action(
	'rest_api_init',
	function () {
		$routes = array(
			array( 'GET', '/desk/groomers', 'wt_api_groomers' ),
			array( 'POST', '/desk/groomers', 'wt_api_groomer_save' ),
			array( 'GET', '/desk/groomers/suggest', 'wt_api_groomer_suggest' ),
			array( 'POST', '/desk/groomers/assign', 'wt_api_groomer_assign' ),
		);
		foreach ( $routes as $r ) {
			register_rest_route(
				'wt/v1',
				$r[1],
				array(
					'methods'             => $r[0],
					'permission_callback' => 'wt_can_desk',
					'callback'            => wt_rest( $r[2] ),
				)
			);
		}
	}
);
