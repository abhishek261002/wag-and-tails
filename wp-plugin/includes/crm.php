<?php
/**
 * Calling CRM for the booking desk:
 * - customer feedback (rating + remark) on completed bookings;
 * - call log with remark, outcome, "last called on" and a next-call reminder, on bookings, customers and leads;
 * - history (calls + the customer's past bookings) for any booking, customer or lead;
 * - new leads added by staff, with full details, ad source and ad tag, convertible to a booking;
 * - a call reminder list (overdue / today / upcoming) across bookings, customers and leads.
 *
 * Records: "call" (CL-…, status column = the booking / lead / customer ref it belongs to) and "lead" (LD-…).
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const WT_CALL_OUTCOMES = array( 'Answered', 'No answer', 'Busy', 'Switched off', 'Call back later', 'Interested', 'Not interested', 'Booked', 'Wrong number' );
const WT_LEAD_STATUSES = array( 'New', 'Contacted', 'Interested', 'Follow-up', 'Booked', 'Not interested', 'Lost' );
const WT_AD_SOURCES    = array( 'Facebook Ads', 'Instagram Ads', 'Google Ads', 'Google Search / Maps', 'WhatsApp', 'Website', 'Referral', 'Walk-in', 'Justdial', 'Event', 'Other' );

/* ---------- feedback (customer) ---------- */

function wt_api_booking_feedback( $in ) {
	$uid   = get_current_user_id();
	$phone = wt_user_phone( $uid );
	$b     = wt_rec_get( 'booking', sanitize_text_field( $in['ref'] ?? '' ) );
	if ( ! $b || ! $phone || ( wt_phone( $b['phone'] ?? '' ) !== $phone && wt_phone( $b['acct'] ?? '' ) !== $phone ) ) {
		return wt_err( 'Booking not found.', 'wt_404', 404 );
	}
	if ( 'Completed' !== ( $b['status'] ?? '' ) ) {
		return wt_err( 'You can give feedback once the grooming is complete.' );
	}
	$rating = (int) ( $in['rating'] ?? 0 );
	$remark = mb_substr( sanitize_textarea_field( (string) ( $in['remark'] ?? '' ) ), 0, 1000 );
	if ( $rating < 1 || $rating > 5 ) {
		return wt_err( 'Tap the stars to rate the groom.' );
	}
	$b = wt_feedback_store( $b, $rating, $remark );
	// Groomed by a partner from the app: the same rating counts for them too, so the customer is asked only once.
	if ( function_exists( 'wt_apps_on' ) && wt_apps_on() && ! empty( $b['job']['partner'] ) ) {
		wt_me_call( $b, 'POST', 'connector/customer/booking/review', array( 'rating' => $rating, 'comment' => mb_substr( $remark, 0, 500 ) ) ); // already rated there: ignored
	}
	return array( 'ok' => true, 'feedback' => $b['feedback'] );
}

/** Keep the rating on the booking and email the office the first time it is 3 or lower. */
function wt_feedback_store( $b, $rating, $remark ) {
	$first         = empty( $b['feedback'] );
	$b['feedback'] = array( 'rating' => $rating, 'remark' => $remark, 'at' => wt_now_label() );
	wt_rec_save( 'booking', $b );
	if ( $first && $rating <= 3 ) {
		$s = wt_config()['settings'];
		wt_email( $s['notifyEmail'] ? $s['notifyEmail'] : get_option( 'admin_email' ), 'Low rating ' . $rating . '/5 on ' . $b['id'], sprintf( "%s (%s) rated booking %s %d/5.\n\nRemark: %s\n\nCall the customer from the booking desk.", $b['name'], $b['phone'], $b['id'], $rating, $remark ? $remark : '-' ) );
	}
	return $b;
}

/* ---------- helpers ---------- */

/** "2026-12-10T15:30" / "2026-12-10 15:30" / "2026-12-10" → "2026-12-10 15:30" (or ''). */
function wt_dt_clean( $v ) {
	$v = trim( str_replace( 'T', ' ', (string) $v ) );
	if ( preg_match( '/^(\d{4}-\d{2}-\d{2})(?: (\d{2}):(\d{2}))?/', $v, $m ) ) {
		return $m[1] . ' ' . ( isset( $m[2] ) ? $m[2] . ':' . $m[3] : '10:00' );
	}
	return '';
}

function wt_dt_label( $v ) {
	if ( ! $v ) {
		return '';
	}
	$t = strtotime( $v . ' UTC' );
	return $t ? gmdate( 'j M Y, g:i A', $t ) : $v;
}

function wt_lead_can_see( $l ) {
	$scope = wt_desk_city();
	return 'all' === $scope || '' === (string) ( $l['city'] ?? '' ) || $l['city'] === $scope;
}

/** Load a call target (booking, lead or customer profile). Returns [type, record] or WP_Error. */
function wt_call_target( $type, $ref ) {
	if ( 'booking' === $type ) {
		$r = wt_rec_get( 'booking', $ref );
		return $r && wt_desk_can_see( $r ) ? array( 'booking', $r ) : wt_err( 'Booking not found.', 'wt_404', 404 );
	}
	if ( 'lead' === $type ) {
		$r = wt_rec_get( 'lead', $ref );
		return $r && wt_lead_can_see( $r ) ? array( 'lead', $r ) : wt_err( 'Lead not found.', 'wt_404', 404 );
	}
	$phone = wt_phone( $ref );
	if ( ! wt_valid_mobile( $phone ) ) {
		return wt_err( 'Customer not found.', 'wt_404', 404 );
	}
	$p = wt_profile_get( $phone );
	if ( ! $p ) {
		$c = function_exists( 'wt_customer' ) ? wt_customer( $phone ) : null;
		$p = array( 'id' => wt_profile_ref( $phone ), 'phone' => $phone, 'name' => $c['name'] ?? '', 'city' => $c['city'] ?? '', '_new' => true );
	}
	return array( 'cprof', $p );
}

function wt_call_save_target( $type, $r ) {
	if ( ! empty( $r['_new'] ) ) {
		unset( $r['_new'] );
		wt_rec_insert( 'cprof', $r, 'CP' );
		return;
	}
	wt_rec_save( $type, $r );
}

/* ---------- calls ---------- */

/** Log a call (remark + outcome) and set / clear the next-call reminder. */
function wt_api_call_log( $in ) {
	$kind = in_array( $in['target'] ?? '', array( 'booking', 'lead', 'customer' ), true ) ? $in['target'] : 'booking';
	$t    = wt_call_target( $kind, sanitize_text_field( (string) ( $in['ref'] ?? '' ) ) );
	if ( is_wp_error( $t ) ) {
		return $t;
	}
	list( $type, $r ) = $t;
	$remark  = mb_substr( sanitize_textarea_field( (string) ( $in['remark'] ?? '' ) ), 0, 1000 );
	$outcome = in_array( $in['outcome'] ?? '', WT_CALL_OUTCOMES, true ) ? $in['outcome'] : '';
	$next    = wt_dt_clean( $in['next'] ?? '' );
	$only    = ! empty( $in['reminderOnly'] );
	if ( ! $only && mb_strlen( trim( $remark ) ) < 2 && ! $outcome ) {
		return wt_err( 'Write a remark or pick how the call went.' );
	}
	$by = wt_desk_name();
	if ( ! $only ) {
		wt_rec_insert(
			'call',
			array(
				'phone'   => wt_phone( $r['phone'] ?? '' ),
				'city'    => (string) ( $r['city'] ?? '' ),
				'status'  => (string) $r['id'],
				'target'  => $kind,
				'ref'     => (string) $r['id'],
				'remark'  => $remark,
				'outcome' => $outcome,
				'next'    => $next,
				'by'      => $by,
				'at'      => wt_now_label(),
				'ts'      => time(),
			),
			'CL'
		);
		$r['lastCalled']  = wt_now_label();
		$r['lastCallTs']  = time();
		$r['lastRemark']  = $remark;
		$r['lastOutcome'] = $outcome;
		$r['lastCallBy']  = $by;
		$r['callCount']   = (int) ( $r['callCount'] ?? 0 ) + 1;
	}
	if ( $next || ! empty( $in['clearNext'] ) || ! $only ) {
		$r['nextCall']     = $next;
		$r['nextCallBy']   = $next ? $by : '';
		$r['nextCallNote'] = $only && $next ? $remark : '';
	}
	if ( 'lead' === $type ) {
		if ( ! empty( $in['leadStatus'] ) && in_array( $in['leadStatus'], WT_LEAD_STATUSES, true ) ) {
			$r['status'] = $in['leadStatus'];
		} elseif ( 'New' === ( $r['status'] ?? 'New' ) && ! $only ) {
			$r['status'] = 'Interested' === $outcome ? 'Interested' : ( 'Not interested' === $outcome ? 'Not interested' : 'Contacted' );
		}
	}
	wt_call_save_target( $type, $r );
	return array( 'ok' => true, 'record' => wt_crm_fields( $r ) );
}

function wt_crm_fields( $r ) {
	return array_intersect_key( (array) $r, array_flip( array( 'id', 'lastCalled', 'lastRemark', 'lastOutcome', 'lastCallBy', 'callCount', 'nextCall', 'nextCallNote', 'status' ) ) );
}

/** Calls + past bookings for a booking, a customer or a lead. */
function wt_api_crm_history( $in ) {
	$kind = in_array( $in['target'] ?? '', array( 'booking', 'lead', 'customer' ), true ) ? $in['target'] : 'booking';
	$t    = wt_call_target( $kind, sanitize_text_field( (string) ( $in['ref'] ?? '' ) ) );
	if ( is_wp_error( $t ) ) {
		return $t;
	}
	list( , $r ) = $t;
	$phone = wt_phone( $r['phone'] ?? '' );
	$calls = array();
	foreach ( wt_rec_list( 'call', array( 'phone' => $phone ), 'id DESC', 300 ) as $c ) {
		$calls[] = array(
			'at'      => $c['at'],
			'by'      => $c['by'],
			'remark'  => $c['remark'],
			'outcome' => $c['outcome'],
			'next'    => $c['next'] ? wt_dt_label( $c['next'] ) : '',
			'ref'     => $c['ref'],
			'target'  => $c['target'],
			'here'    => $c['ref'] === $r['id'],
		);
	}
	$books = array();
	foreach ( wt_rec_list( 'booking', array( 'phone' => $phone ), 'skey DESC', 100 ) as $b ) {
		if ( ! wt_desk_can_see( $b ) ) {
			continue;
		}
		$books[] = array(
			'id'      => $b['id'],
			'date'    => $b['date'],
			'slot'    => $b['slot'] ?? '',
			'pkg'     => $b['pkg'] ?? '',
			'pkgName' => $b['pkgName'] ?? '',
			'custom'  => ! empty( $b['custom'] ),
			'total'   => (float) ( $b['total'] ?? 0 ),
			'status'  => $b['status'],
			'city'    => $b['city'],
			'pet'     => trim( ( $b['petName'] ?? '' ) . ' ' . ( $b['breed'] ?? '' ) ),
			'rating'  => (int) ( $b['feedback']['rating'] ?? 0 ),
			'payMode' => $b['payMode'] ?? '',
		);
	}
	$changes = array();
	if ( 'booking' === $kind ) {
		foreach ( (array) ( $r['history'] ?? array() ) as $h ) {
			$changes[] = array( 'what' => 'Date changed from ' . wt_fmt_date( $h['date'] ) . ', ' . $h['slot'] . ( $h['reason'] ? ' (' . $h['reason'] . ')' : '' ), 'by' => $h['by'] ?? '', 'at' => $h['at'] ?? '' );
		}
		foreach ( (array) ( $r['priceLog'] ?? array() ) as $h ) {
			$changes[] = array( 'what' => 'Price ' . wt_money( $h['from'] ) . ' → ' . wt_money( $h['to'] ) . ( $h['reason'] ? ' (' . $h['reason'] . ')' : '' ), 'by' => $h['by'], 'at' => $h['at'] );
		}
		foreach ( (array) ( $r['detailLog'] ?? array() ) as $h ) {
			$changes[] = array( 'what' => 'Edited: ' . implode( ', ', $h['fields'] ) . ( $h['reason'] ? ' (' . $h['reason'] . ')' : '' ), 'by' => $h['by'], 'at' => $h['at'] );
		}
	}
	return array( 'calls' => $calls, 'bookings' => $books, 'changes' => $changes, 'crm' => wt_crm_fields( $r ), 'notes' => ( wt_profile_get( $phone ) ?? array() )['notes'] ?? '' );
}

/** Call reminders: overdue, today and upcoming next calls across bookings, customers and leads. */
function wt_api_call_reminders( $in ) {
	$scope = wt_desk_city();
	$now   = current_time( 'Y-m-d H:i' );
	$today = wt_today();
	$items = array();
	$add   = function ( $kind, $r, $title, $sub ) use ( &$items ) {
		$items[] = array(
			'target'     => $kind,
			'ref'        => 'customer' === $kind ? wt_phone( $r['phone'] ) : $r['id'],
			'id'         => $r['id'],
			'name'       => $r['name'] ?? '',
			'phone'      => wt_phone( $r['phone'] ?? '' ),
			'city'       => $r['city'] ?? '',
			'next'       => $r['nextCall'],
			'nextLabel'  => wt_dt_label( $r['nextCall'] ),
			'lastCalled' => $r['lastCalled'] ?? '',
			'lastRemark' => $r['lastRemark'] ?? '',
			'note'       => $r['nextCallNote'] ?? '',
			'title'      => $title,
			'sub'        => $sub,
		);
	};
	foreach ( wt_all_bookings() as $b ) {
		if ( ! empty( $b['nextCall'] ) && wt_desk_can_see( $b ) ) {
			$add( 'booking', $b, 'Booking ' . $b['id'], wt_fmt_date( $b['date'] ) . ' · ' . $b['status'] );
		}
	}
	foreach ( wt_rec_list( 'lead', array(), 'id DESC', 5000 ) as $l ) {
		if ( ! empty( $l['nextCall'] ) && wt_lead_can_see( $l ) && ! in_array( $l['status'] ?? '', array( 'Booked', 'Not interested', 'Lost' ), true ) ) {
			$add( 'lead', $l, 'Lead ' . $l['id'], ( $l['status'] ?? 'New' ) . ( ! empty( $l['source'] ) ? ' · ' . $l['source'] : '' ) );
		}
	}
	foreach ( wt_rec_list( 'cprof', array(), 'id DESC', 20000 ) as $p ) {
		if ( ! empty( $p['nextCall'] ) && ( 'all' === $scope || '' === (string) ( $p['city'] ?? '' ) || $p['city'] === $scope ) ) {
			$add( 'customer', $p, 'Customer', 'Follow-up call' );
		}
	}
	usort(
		$items,
		function ( $a, $b ) {
			return strcmp( $a['next'], $b['next'] );
		}
	);
	$out = array( 'overdue' => array(), 'today' => array(), 'upcoming' => array() );
	foreach ( $items as $i ) {
		$d = substr( $i['next'], 0, 10 );
		if ( $i['next'] < $now && $d < $today ) {
			$out['overdue'][] = $i;
		} elseif ( $d === $today ) {
			$i['late']      = $i['next'] < $now;
			$out['today'][] = $i;
		} elseif ( $d > $today ) {
			$out['upcoming'][] = $i;
		} else {
			$out['overdue'][] = $i;
		}
	}
	$out['upcoming'] = array_slice( $out['upcoming'], 0, 200 );
	$out['counts']   = array( 'overdue' => count( $out['overdue'] ), 'today' => count( $out['today'] ), 'upcoming' => count( $out['upcoming'] ) );
	return $out;
}

/* ---------- leads ---------- */

function wt_api_leads( $in ) {
	$where  = array();
	$scope  = wt_desk_city();
	$status = sanitize_text_field( $in['status'] ?? 'open' );
	if ( in_array( $status, WT_LEAD_STATUSES, true ) ) {
		$where['status'] = $status;
	}
	$list = wt_rec_list( 'lead', $where, 'id DESC', 5000 );
	$src  = sanitize_text_field( $in['source'] ?? '' );
	$city = sanitize_text_field( $in['city'] ?? 'all' );
	$q    = mb_strtolower( trim( sanitize_text_field( (string) ( $in['q'] ?? '' ) ) ) );
	$out  = array();
	foreach ( $list as $l ) {
		if ( ! wt_lead_can_see( $l ) ) {
			continue;
		}
		if ( 'open' === $status && in_array( $l['status'] ?? 'New', array( 'Booked', 'Not interested', 'Lost' ), true ) ) {
			continue;
		}
		if ( $src && ( $l['source'] ?? '' ) !== $src ) {
			continue;
		}
		if ( 'all' !== $city && 'all' === $scope && ( $l['city'] ?? '' ) !== $city ) {
			continue;
		}
		if ( '' !== $q ) {
			$hay = mb_strtolower( implode( ' ', array( $l['id'], $l['name'] ?? '', $l['phone'] ?? '', $l['altPhone'] ?? '', $l['adTag'] ?? '', $l['source'] ?? '', implode( ' ', wp_list_pluck( (array) ( $l['pets'] ?? array() ), 'name' ) ), implode( ' ', wp_list_pluck( (array) ( $l['pets'] ?? array() ), 'breed' ) ) ) ) );
			if ( false === mb_strpos( $hay, $q ) ) {
				continue;
			}
		}
		$l['customer'] = function_exists( 'wt_customer' ) && ( $c = wt_customer( $l['phone'] ) ) && ! empty( $c['bookings'] ) ? (int) $c['bookings'] : 0; // phpcs:ignore
		$out[]         = $l;
	}
	$counts = array();
	foreach ( $list as $l ) {
		if ( wt_lead_can_see( $l ) ) {
			$st            = $l['status'] ?? 'New';
			$counts[ $st ] = ( $counts[ $st ] ?? 0 ) + 1;
		}
	}
	return array( 'list' => $out, 'counts' => $counts, 'statuses' => WT_LEAD_STATUSES, 'sources' => WT_AD_SOURCES, 'outcomes' => WT_CALL_OUTCOMES );
}

/** Add or edit a lead. */
function wt_api_lead_save( $in ) {
	$id  = sanitize_text_field( (string) ( $in['id'] ?? '' ) );
	$old = $id ? wt_rec_get( 'lead', $id ) : null;
	if ( $id && ( ! $old || ! wt_lead_can_see( $old ) ) ) {
		return wt_err( 'Lead not found.', 'wt_404', 404 );
	}
	if ( ! empty( $in['delete'] ) ) {
		if ( ! current_user_can( 'manage_options' ) ) {
			return wt_err( 'Only an admin can delete leads.', 'wt_forbidden', 403 );
		}
		wt_rec_delete( 'lead', $id );
		return array( 'ok' => true );
	}
	if ( $old && ! empty( $in['markBooked'] ) ) {
		$old['status']     = 'Booked';
		$old['bookingRef'] = sanitize_text_field( (string) ( $in['bookingRef'] ?? '' ) );
		$old['nextCall']   = '';
		$old['editedBy']   = wt_desk_name();
		$old['editedAt']   = wt_now_label();
		wt_rec_save( 'lead', $old );
		return array( 'ok' => true, 'lead' => $old );
	}
	$name  = mb_substr( sanitize_text_field( (string) ( $in['name'] ?? '' ) ), 0, 80 );
	$phone = wt_phone( $in['phone'] ?? '' );
	if ( ! wt_valid_mobile( $phone ) ) {
		return wt_err( 'Enter a valid 10-digit mobile number.' );
	}
	$scope = wt_desk_city();
	$city  = (string) ( $in['city'] ?? '' );
	if ( $city && ! wt_city( $city ) ) {
		$city = '';
	}
	if ( 'all' !== $scope ) {
		$city = $scope;
	}
	if ( ! $old ) {
		foreach ( wt_rec_list( 'lead', array( 'phone' => $phone ), 'id DESC', 20 ) as $dup ) {
			if ( ! in_array( $dup['status'] ?? '', array( 'Booked', 'Not interested', 'Lost' ), true ) ) {
				return wt_err( 'This number is already an open lead (' . $dup['id'] . ', ' . ( $dup['name'] ? $dup['name'] : 'no name' ) . '). Open that lead instead.' );
			}
		}
	}
	$f   = function ( $k, $n ) use ( $in ) {
		return mb_substr( sanitize_text_field( (string) ( $in[ $k ] ?? '' ) ), 0, $n );
	};
	$rec = array_merge(
		(array) $old,
		array(
			'name'     => $name,
			'phone'    => $phone,
			'altPhone' => '' === trim( (string) ( $in['altPhone'] ?? '' ) ) ? '' : wt_phone( $in['altPhone'] ),
			'email'    => sanitize_email( $in['email'] ?? '' ),
			'city'     => $city,
			'area'     => $f( 'area', 80 ),
			'address'  => mb_substr( sanitize_textarea_field( (string) ( $in['address'] ?? '' ) ), 0, 400 ),
			'pincode'  => $f( 'pincode', 6 ),
			'mapLink'  => esc_url_raw( (string) ( $in['mapLink'] ?? '' ) ),
			'pets'     => function_exists( 'wt_clean_pets' ) ? wt_clean_pets( $in['pets'] ?? array() ) : array(),
			'interest' => $f( 'interest', 120 ),
			'budget'   => $f( 'budget', 40 ),
			'source'   => in_array( $in['source'] ?? '', WT_AD_SOURCES, true ) ? $in['source'] : 'Other',
			'adTag'    => $f( 'adTag', 120 ),
			'notes'    => mb_substr( sanitize_textarea_field( (string) ( $in['notes'] ?? '' ) ), 0, 1500 ),
			'status'   => in_array( $in['status'] ?? '', WT_LEAD_STATUSES, true ) ? $in['status'] : ( $old['status'] ?? 'New' ),
		)
	);
	if ( isset( $in['nextCall'] ) ) {
		$rec['nextCall'] = wt_dt_clean( $in['nextCall'] );
	}
	if ( ! empty( $in['bookingRef'] ) ) {
		$rec['bookingRef'] = sanitize_text_field( $in['bookingRef'] );
		$rec['status']     = 'Booked';
		$rec['nextCall']   = '';
	}
	$rec['editedBy'] = wt_desk_name();
	$rec['editedAt'] = wt_now_label();
	if ( $old ) {
		wt_rec_save( 'lead', $rec );
	} else {
		$rec['addedBy'] = wt_desk_name();
		$rec            = wt_rec_insert( 'lead', $rec, 'LD' );
		$rm             = mb_substr( sanitize_textarea_field( (string) ( $in['firstRemark'] ?? '' ) ), 0, 1000 );
		if ( $rm ) {
			wt_api_call_log( array( 'target' => 'lead', 'ref' => $rec['id'], 'remark' => $rm, 'outcome' => in_array( $in['firstOutcome'] ?? '', WT_CALL_OUTCOMES, true ) ? $in['firstOutcome'] : '', 'next' => $rec['nextCall'] ?? '' ) );
			$rec = wt_rec_get( 'lead', $rec['id'] );
		}
	}
	return array( 'ok' => true, 'lead' => $rec );
}

/** Leads as CSV (admin). */
function wt_api_leads_csv( $in ) {
	$in['status'] = $in['status'] ?? 'all';
	$list         = wt_api_leads( $in )['list'];
	$rows         = array();
	foreach ( $list as $l ) {
		$rows[] = array( $l['id'], $l['created'] ?? '', $l['status'] ?? '', $l['name'] ?? '', $l['phone'] ?? '', $l['altPhone'] ?? '', $l['email'] ?? '', wt_city_name( $l['city'] ?? '' ), $l['area'] ?? '', $l['address'] ?? '', $l['pincode'] ?? '', implode( '; ', array_map( function ( $p ) { return trim( ( $p['name'] ?? '' ) . ' ' . ( $p['type'] ?? '' ) . ' ' . ( $p['breed'] ?? '' ) ); }, (array) ( $l['pets'] ?? array() ) ) ), $l['interest'] ?? '', $l['source'] ?? '', $l['adTag'] ?? '', $l['lastCalled'] ?? '', $l['lastRemark'] ?? '', wt_dt_label( $l['nextCall'] ?? '' ), (int) ( $l['callCount'] ?? 0 ), $l['notes'] ?? '', $l['addedBy'] ?? '', $l['bookingRef'] ?? '' ); // phpcs:ignore
	}
	wt_csv_send( 'leads-' . wp_date( 'Y-m-d' ) . '.csv', array( 'Lead ID', 'Added', 'Status', 'Name', 'Phone', 'Other phone', 'Email', 'City', 'Area', 'Address', 'Pincode', 'Pets', 'Interested in', 'Ad source', 'Ad tag', 'Last called', 'Last remark', 'Next call', 'Calls', 'Notes', 'Added by', 'Booking' ), $rows );
}

add_action(
	'rest_api_init',
	function () {
		$routes = array(
			array( 'POST', '/me/bookings/(?P<ref>[A-Za-z0-9-]+)/feedback', 'is_user_logged_in', 'wt_api_booking_feedback' ),
			array( 'POST', '/desk/calls', 'wt_can_desk', 'wt_api_call_log' ),
			array( 'GET', '/desk/history', 'wt_can_desk', 'wt_api_crm_history' ),
			array( 'GET', '/desk/reminders', 'wt_can_desk', 'wt_api_call_reminders' ),
			array( 'GET', '/desk/leads', 'wt_can_desk', 'wt_api_leads' ),
			array( 'POST', '/desk/leads', 'wt_can_desk', 'wt_api_lead_save' ),
			array( 'GET', '/desk/leads/csv', 'wt_can_admin', 'wt_api_leads_csv' ),
		);
		foreach ( $routes as $r ) {
			register_rest_route(
				'wt/v1',
				$r[1],
				array(
					'methods'             => $r[0],
					'permission_callback' => $r[2],
					'callback'            => wt_rest( $r[3] ),
				)
			);
		}
	}
);
