<?php
/**
 * Blocked dates and locked time slots: groomer leave, holidays, or a busy hour. A block stops new bookings in a city for whole days
 * or a time window. Customers simply see those times as "Booked".
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function wt_blocks() {
	$b = get_option( 'wt_blocks', array() );
	return is_array( $b ) ? $b : array();
}

/** Does a block count for this service? Blocks made before walks could be locked are for grooming. */
function wt_block_is( $b, $svc ) {
	$for = $b['svc'] ?? 'grooming';
	return 'both' === $for || $svc === $for;
}

/** Blocks that touch this city on this date. City 'all' blocks every city. */
function wt_blocks_for( $city_id, $date, $svc = 'grooming' ) {
	$out = array();
	foreach ( wt_blocks() as $b ) {
		if ( wt_block_is( $b, $svc ) && ( 'all' === $b['city'] || $b['city'] === $city_id ) && $date >= $b['from'] && $date <= $b['to'] ) {
			$out[] = $b;
		}
	}
	return $out;
}

/**
 * How many groomers a block takes away from a slot [s, s+len) in minutes.
 * Returns PHP_INT_MAX for "all groomers".
 */
function wt_block_off( $blocks, $s, $len ) {
	$off = 0;
	foreach ( $blocks as $b ) {
		$bs = '' === $b['start'] ? 0 : wt_hm_to_min( $b['start'] );
		$be = '' === $b['end'] ? 24 * 60 : wt_hm_to_min( $b['end'] );
		if ( $s < $be && $bs < $s + $len ) {
			if ( empty( $b['off'] ) ) {
				return PHP_INT_MAX;
			}
			$off += (int) $b['off'];
		}
	}
	return $off;
}

/** Dates (next N days) when a city is closed all day, for the booking calendar. */
function wt_blocked_days() {
	$cfg  = wt_config();
	$days = max( 1, (int) ( $cfg['settings']['maxDaysAhead'] ?? 45 ) );
	$out  = array();
	$all  = wt_blocks();
	if ( ! $all ) {
		return $out;
	}
	foreach ( $cfg['cities'] as $c ) {
		if ( empty( $c['service'] ) ) {
			continue;
		}
		$cap  = max( 1, (int) ( $c['capacity'] ?? 1 ) );
		$list = array();
		for ( $i = 0; $i <= $days; $i++ ) {
			$d    = wt_today( $i );
			$bl   = wt_blocks_for( $c['id'], $d );
			$open = wt_slot_settings( $cfg, $c );
			if ( $bl && wt_block_off( $bl, $open['open'], $open['close'] - $open['open'] ) >= $cap ) {
				// closed only if every part of the working day is covered
				$closed = true;
				for ( $m = $open['open']; $m < $open['close']; $m += 15 ) {
					if ( wt_block_off( $bl, $m, 15 ) < $cap ) {
						$closed = false;
						break;
					}
				}
				if ( $closed ) {
					$list[] = $d;
				}
			}
		}
		if ( $list ) {
			$out[ $c['id'] ] = $list;
		}
	}
	return $out;
}

/** Locked walk times, for the apps (walks are booked there, not in this calendar). */
function wt_walk_blocks() {
	$out = array();
	foreach ( wt_blocks() as $b ) {
		if ( wt_block_is( $b, 'walking' ) && $b['to'] >= wt_today() ) {
			$out[] = array( 'city' => $b['city'], 'from' => $b['from'], 'to' => $b['to'], 'start' => $b['start'], 'end' => $b['end'] );
		}
	}
	return $out;
}

/** One day in one city, slot by slot, for the "Lock time slots" screen. */
function wt_api_blocks_day( $in ) {
	$cfg  = wt_config();
	$city = wt_city( sanitize_text_field( $in['city'] ?? '' ), $cfg );
	$date = sanitize_text_field( $in['date'] ?? '' );
	$svc  = 'walking' === ( $in['svc'] ?? '' ) ? 'walking' : 'grooming';
	if ( ! $city || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) ) {
		return wt_err( 'Choose a city and a date.' );
	}
	$st    = wt_slot_settings( $cfg, $city );
	$jobs  = array();
	if ( 'grooming' === $svc ) {
		foreach ( wt_rec_list( 'booking', array( 'city' => $city['id'], 'date' => $date, 'status' => array( 'Confirmed', 'Rescheduled' ) ), 'skey ASC', 500 ) as $b ) {
			$span = $b['date'] === $date ? wt_booking_span( $b, $cfg ) : null;
			if ( $span ) {
				$jobs[] = $span;
			}
		}
	}
	$out = array();
	for ( $s = $st['open']; $s < $st['close']; $s += $st['step'] ) {
		$e    = min( $st['close'], $s + $st['step'] );
		$cell = array( 'start' => wt_min_to_hm( $s ), 'end' => wt_min_to_hm( $e ), 'label' => wt_slot_label( $s, $e - $s ), 'state' => 'open', 'booked' => 0 );
		foreach ( wt_blocks_for( $city['id'], $date, $svc ) as $b ) {
			if ( ! empty( $b['off'] ) || ! wt_block_off( array( $b ), $s, $e - $s ) ) {
				continue; // only some groomers are away: the slot is still open
			}
			// Exactly this slot: a tap unlocks it. Part of a longer block: remove that block in the list below.
			$own           = $b['city'] === $city['id'] && $b['from'] === $date && $b['to'] === $date && $b['start'] === $cell['start'] && $b['end'] === $cell['end'] && ( $b['svc'] ?? 'grooming' ) === $svc;
			$cell['state'] = $own && 'blocked' !== $cell['state'] ? 'locked' : 'blocked';
			$cell['id']    = $own ? $b['id'] : ( $cell['id'] ?? '' );
			$cell['note']  = $b['note'];
		}
		foreach ( $jobs as $j ) {
			$cell['booked'] += $j[0] < $e && $s < $j[0] + $j[1] ? 1 : 0;
		}
		$out[] = $cell;
	}
	return array( 'slots' => $out, 'step' => $st['step'], 'gap' => $st['buffer'], 'groomers' => max( 1, (int) ( $city['capacity'] ?? 1 ) ) );
}

/** Bookings already made inside a block, so the admin can reschedule them. */
function wt_block_clashes( $b ) {
	$cfg = wt_config();
	$out = array();
	if ( ! wt_block_is( $b, 'grooming' ) ) {
		return $out;
	}
	foreach ( wt_rec_list( 'booking', array( 'status' => array( 'Confirmed', 'Rescheduled', 'Pending payment' ) ), 'skey ASC', 2000 ) as $bk ) {
		if ( empty( $bk['date'] ) || $bk['date'] < $b['from'] || $bk['date'] > $b['to'] || ( 'all' !== $b['city'] && $bk['city'] !== $b['city'] ) ) {
			continue;
		}
		$span = wt_booking_span( $bk, $cfg );
		if ( $span && wt_block_off( array( $b ), $span[0], $span[1] ) <= 0 ) {
			continue;
		}
		$out[] = array(
			'id'    => $bk['id'],
			'date'  => $bk['date'],
			'slot'  => $bk['slot'] ?? '',
			'name'  => $bk['name'] ?? '',
			'city'  => $bk['city'],
		);
	}
	return $out;
}

function wt_api_blocks_list() {
	$today = wt_today();
	$list  = array();
	foreach ( wt_blocks() as $b ) {
		if ( $b['to'] < $today ) {
			continue;
		}
		$b['clashes'] = wt_block_clashes( $b );
		$list[]       = $b;
	}
	usort(
		$list,
		function ( $x, $y ) {
			return strcmp( $x['from'], $y['from'] );
		}
	);
	return array( 'list' => $list );
}

function wt_api_blocks_save( $in ) {
	$all = wt_blocks();
	if ( 'delete' === ( $in['action'] ?? '' ) ) {
		$id  = sanitize_key( $in['id'] ?? '' );
		$all = array_values(
			array_filter(
				$all,
				function ( $b ) use ( $id ) {
					return $b['id'] !== $id;
				}
			)
		);
		update_option( 'wt_blocks', $all, false );
		return array( 'ok' => true );
	}
	$cfg  = wt_config();
	$city = sanitize_text_field( $in['city'] ?? '' );
	if ( 'all' !== $city && ! wt_city( $city, $cfg ) ) {
		return wt_err( 'Choose a city.' );
	}
	$from = sanitize_text_field( $in['from'] ?? '' );
	$to   = sanitize_text_field( $in['to'] ?? '' );
	$to   = $to ? $to : $from;
	if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $from ) || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $to ) ) {
		return wt_err( 'Choose the dates to block.' );
	}
	if ( $to < $from ) {
		return wt_err( 'The end date is before the start date.' );
	}
	if ( $to < wt_today() ) {
		return wt_err( 'Those dates have already passed.' );
	}
	$start = '';
	$end   = '';
	if ( empty( $in['allDay'] ) ) {
		$start = sanitize_text_field( $in['start'] ?? '' );
		$end   = sanitize_text_field( $in['end'] ?? '' );
		if ( null === wt_hm_to_min( $start ) || null === wt_hm_to_min( $end ) || wt_hm_to_min( $end ) <= wt_hm_to_min( $start ) ) {
			return wt_err( 'Enter a time range, for example 13:00 to 17:00, or tick "Whole day".' );
		}
	}
	$svc = in_array( $in['svc'] ?? '', array( 'grooming', 'walking', 'both' ), true ) ? $in['svc'] : 'grooming';
	$off = max( 0, (int) ( $in['off'] ?? 0 ) );
	if ( $off && 'grooming' !== $svc ) {
		return wt_err( 'Dog walks can only be blocked for everyone. Choose "All" under Who is off, or block grooming only.' );
	}
	$b     = array(
		'id'    => strtolower( wp_generate_password( 8, false ) ),
		'city'  => $city,
		'from'  => $from,
		'to'    => $to,
		'start' => $start,
		'end'   => $end,
		'off'   => $off,
		'svc'   => $svc,
		'note'  => sanitize_text_field( mb_substr( (string) ( $in['note'] ?? '' ), 0, 120 ) ),
		'by'    => wp_get_current_user()->display_name,
		'at'    => wp_date( 'Y-m-d H:i' ),
	);
	$all[] = $b;
	update_option( 'wt_blocks', $all, false );
	return array( 'block' => $b, 'clashes' => wt_block_clashes( $b ) );
}

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'wt/v1',
			'/blocked-days',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => wt_rest(
					function () {
						return array( 'days' => wt_blocked_days() );
					}
				),
			)
		);
		register_rest_route(
			'wt/v1',
			'/admin/blocks/day',
			array(
				'methods'             => 'GET',
				'permission_callback' => 'wt_can_admin',
				'callback'            => wt_rest( 'wt_api_blocks_day' ),
			)
		);
		register_rest_route(
			'wt/v1',
			'/admin/blocks',
			array(
				array(
					'methods'             => 'GET',
					'permission_callback' => 'wt_can_admin',
					'callback'            => wt_rest( 'wt_api_blocks_list' ),
				),
				array(
					'methods'             => 'POST',
					'permission_callback' => 'wt_can_admin',
					'callback'            => wt_rest( 'wt_api_blocks_save' ),
				),
			)
		);
	}
);
