<?php
/**
 * SEO (v1.20): a crawlable page per city (/home-pet-grooming/<city>/), a city chooser
 * (/home-pet-grooming/), a pet insurance page (/pet-insurance/), server-rendered content the app
 * keeps on screen, titles, meta descriptions, Open Graph and structured data.
 *
 * Every landing page is a normal WordPress page whose content is [wag_and_tails landing="…"], so it
 * appears in the WordPress sitemap and can be edited like any page. The booking app runs on it.
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const WT_SEO_BRAND = 'Wag & Tails';

/** Default localities per city. Admin can replace the list per city in Cities & walking. */
function wt_default_areas( $city ) {
	$a = array(
		'kanpur'              => 'Nawabganj, Kalyanpur, Swaroop Nagar, Kakadeo, Civil Lines, Tilak Nagar, Arya Nagar, Azad Nagar, Vishnupuri, Rawatpur, Gumti No. 5, Harsh Nagar, Govind Nagar, Kidwai Nagar, Barra, Shyam Nagar, Panki, Indira Nagar, Awas Vikas, Keshav Nagar, Saket Nagar, Yashoda Nagar, Naubasta, Juhi, Lal Bangla, Chakeri, Jajmau, Ashok Nagar, Mall Road, Pandu Nagar, Shastri Nagar, Gita Nagar, Sharda Nagar, Benajhabar, Krishna Nagar, Kalyanpur Awas Vikas, Gwaltoli, Parade, Ratan Lal Nagar, Hanspuram',
		'lucknow'             => 'Gomti Nagar, Gomti Nagar Extension, Indira Nagar, Aliganj, Hazratganj, Mahanagar, Jankipuram, Vikas Nagar, Aashiana, Alambagh, Rajajipuram, Chinhat, Sushant Golf City, Vrindavan Yojana, Kapoorthala, Nishatganj, Faizabad Road, Sitapur Road, Telibagh, LDA Colony, Krishna Nagar, Charbagh, Aminabad, Lalbagh, Butler Colony, Raibareli Road, Kursi Road, Vibhuti Khand, Viraj Khand, Vipul Khand, Ashiyana, Para, Sector Q Aliganj, Kalyanpur Lucknow, Gulistan Colony',
		'pune'                => 'Baner, Aundh, Balewadi, Bavdhan, Pashan, Kothrud, Viman Nagar, Kalyani Nagar, Koregaon Park, Kharadi, Wagholi, Hadapsar, Magarpatta, Undri, NIBM Road, Kondhwa, Wanowrie, Camp, Shivaji Nagar, Deccan, Sinhagad Road, Warje, Katraj, Bibwewadi, Yerawada, Vishrantwadi, Dhanori, Lohegaon, Sus, Mahalunge, Hinjewadi, Wakad, Model Colony, Sadashiv Peth, Karve Nagar',
		'pcmc'                => 'Pimple Saudagar, Pimple Nilakh, Pimple Gurav, Wakad, Ravet, Akurdi, Nigdi, Chinchwad, Pimpri, Bhosari, Moshi, Chikhali, Thergaon, Rahatani, Tathawade, Punawale, Kalewadi, Sangvi, Dapodi, Pradhikaran, Kasarwadi, Charholi, Dighi, Hinjewadi Phase 1, Hinjewadi Phase 2, Hinjewadi Phase 3, Maan, Marunji',
		'hyderabad'           => 'Banjara Hills, Jubilee Hills, Gachibowli, Kondapur, Madhapur, HITEC City, Kukatpally, Miyapur, Manikonda, Narsingi, Kokapet, Financial District, Tellapur, Puppalaguda, Begumpet, Ameerpet, Somajiguda, Secunderabad, Kompally, Uppal, LB Nagar, Dilsukhnagar, Tolichowki, Mehdipatnam, Attapur, Nizampet, Bachupally, Kondapur, Gachibowli, Alwal, Sainikpuri, AS Rao Nagar, Habsiguda, Tarnaka, Himayatnagar',
		'north-mumbai'        => 'Andheri East, Andheri West, Jogeshwari, Goregaon, Malad, Kandivali, Borivali, Dahisar, Versova, Lokhandwala, Juhu, Vile Parle, Santacruz, Khar, Bandra West, Bandra East, Powai, Ghatkopar, Vikhroli, Kanjurmarg, Bhandup, Mulund, Chandivali, Marol, Oshiwara, Mira Road, Bhayandar, Thane West',
		'south-mumbai'        => 'Colaba, Cuffe Parade, Nariman Point, Churchgate, Fort, Marine Drive, Malabar Hill, Peddar Road, Breach Candy, Altamount Road, Tardeo, Mahalaxmi, Worli, Lower Parel, Prabhadevi, Dadar, Mahim, Matunga, Sion, Wadala, Parel, Byculla, Mazgaon, Girgaon, Grant Road, Kemps Corner, Chembur',
		'navi-mumbai'         => 'Vashi, Nerul, CBD Belapur, Kharghar, Panvel, New Panvel, Airoli, Ghansoli, Kopar Khairane, Sanpada, Seawoods, Ulwe, Kamothe, Kalamboli, Juinagar, Turbhe, Taloja, Dronagiri, Rabale',
		'indore'              => 'Vijay Nagar, Palasia, Old Palasia, New Palasia, Scheme No. 54, Scheme No. 78, Scheme No. 140, Nipania, Bicholi Mardana, Rau, Bhawarkua, Rajendra Nagar, Annapurna, Sudama Nagar, Mahalaxmi Nagar, Saket Nagar, Khajrana, AB Road, Super Corridor, Silicon City, Tejaji Nagar, MR 10, Kanadia Road, Bengali Square, Manik Bagh, Sapna Sangeeta, Race Course Road, Sukhliya, Lasudia',
		'jaipur'              => 'Malviya Nagar, Mansarovar, Vaishali Nagar, C-Scheme, Raja Park, Jagatpura, Tonk Road, Bani Park, Sodala, Civil Lines, Jhotwara, Sitapura, Pratap Nagar, Shyam Nagar, Ajmer Road, Gopalpura, Durgapura, Adarsh Nagar, Bapu Nagar, Jawahar Nagar, Sanganer, Vidhyadhar Nagar, Nirman Nagar, Sirsi Road, Muhana',
		'new-delhi'           => 'Saket, Vasant Kunj, Vasant Vihar, Hauz Khas, Green Park, Safdarjung Enclave, Greater Kailash, Defence Colony, Lajpat Nagar, Malviya Nagar, Kalkaji, Nehru Place, Sarita Vihar, Chanakyapuri, Connaught Place, Karol Bagh, Rajouri Garden, Punjabi Bagh, Janakpuri, Dwarka, Pitampura, Rohini, Model Town, Mayur Vihar, Preet Vihar, Patparganj, Shalimar Bagh, Paschim Vihar, Chhatarpur, Sainik Farm',
		'noida-greater-noida' => 'Sector 18, Sector 44, Sector 50, Sector 61, Sector 62, Sector 75, Sector 76, Sector 77, Sector 78, Sector 93, Sector 100, Sector 104, Sector 107, Sector 128, Sector 137, Sector 143, Sector 150, Noida Extension, Greater Noida West, Gaur City, Pari Chowk, Alpha 1, Alpha 2, Beta 1, Gamma 1, Knowledge Park, Jaypee Greens, Indirapuram, Vaishali, Crossings Republik',
		'gurgaon'             => 'DLF Phase 1, DLF Phase 2, DLF Phase 3, DLF Phase 4, DLF Phase 5, Golf Course Road, Golf Course Extension Road, Sohna Road, Sushant Lok, South City 1, South City 2, Nirvana Country, Sector 56, Sector 57, MG Road, Palam Vihar, New Gurgaon, Dwarka Expressway, Sector 82, Cyber City, Malibu Towne, Sector 49, Sector 50, Sector 65, Sector 67, Sector 69, Sector 70, Sector 102, Sector 109, Sector 104',
	);
	return isset( $a[ $city ] ) ? array_values( array_unique( array_map( 'trim', explode( ',', $a[ $city ] ) ) ) ) : array();
}

function wt_city_areas( $c ) {
	$list = array_filter( array_map( 'trim', preg_split( '/[\r\n,]+/', (string) ( $c['areas'] ?? '' ) ) ) );
	return $list ? array_values( array_unique( $list ) ) : wt_default_areas( $c['id'] );
}

/* ---------- landing pages ---------- */

function wt_seo_pages() {
	$p = get_option( 'wt_seo_pages' );
	return is_array( $p ) ? $p : array( 'cities' => array() );
}

function wt_seo_url( $kind, $city = '' ) {
	$p  = wt_seo_pages();
	$id = 'city' === $kind ? (int) ( $p['cities'][ $city ] ?? 0 ) : (int) ( $p[ $kind ] ?? 0 );
	return $id && 'publish' === get_post_status( $id ) ? get_permalink( $id ) : '';
}

/** Create or update the landing pages. Safe to call often: it only writes when something changed. */
function wt_seo_sync_pages() {
	if ( ! function_exists( 'wp_insert_post' ) ) {
		return;
	}
	$cfg   = wt_config();
	$pages = wt_seo_pages();
	$tpl   = '';
	$app   = (int) get_option( 'wt_page_id' );
	if ( $app ) {
		$tpl = (string) get_post_meta( $app, '_wp_page_template', true );
	}
	$ensure = function ( $id, $slug, $title, $content, $parent = 0, $status = 'publish' ) use ( $tpl ) {
		$post = $id ? get_post( $id ) : null;
		if ( ! $post || 'trash' === $post->post_status ) {
			$found = get_page_by_path( $parent ? get_post_field( 'post_name', $parent ) . '/' . $slug : $slug );
			if ( $found && false !== strpos( $found->post_content, 'wag_and_tails' ) ) {
				$post = $found;
			}
		}
		if ( $post ) {
			$upd = array();
			if ( $post->post_content !== $content ) {
				$upd['post_content'] = $content;
			}
			if ( $post->post_status !== $status ) {
				$upd['post_status'] = $status;
			}
			if ( $upd ) {
				$upd['ID'] = $post->ID;
				wp_update_post( $upd );
			}
			$id = $post->ID;
		} else {
			if ( 'publish' !== $status ) {
				return 0;
			}
			$id = wp_insert_post(
				array(
					'post_type'    => 'page',
					'post_status'  => 'publish',
					'post_title'   => $title,
					'post_name'    => $slug,
					'post_parent'  => $parent,
					'post_content' => $content,
				)
			);
			if ( is_wp_error( $id ) ) {
				return 0;
			}
		}
		if ( $tpl && get_post_meta( $id, '_wp_page_template', true ) !== $tpl ) {
			update_post_meta( $id, '_wp_page_template', $tpl );
		}
		return (int) $id;
	};
	$chooser          = $ensure( (int) ( $pages['chooser'] ?? 0 ), 'home-pet-grooming', 'Home Pet Grooming', '[wag_and_tails landing="cities"]' );
	$pages['chooser'] = $chooser;
	foreach ( $cfg['cities'] as $c ) {
		$on                            = ! empty( $c['service'] );
		$id                            = $ensure( (int) ( $pages['cities'][ $c['id'] ] ?? 0 ), sanitize_title( $c['id'] ), 'Home Pet Grooming in ' . $c['name'], '[wag_and_tails landing="city" city="' . esc_attr( $c['id'] ) . '"]', $chooser, $on ? 'publish' : 'draft' );
		$pages['cities'][ $c['id'] ] = $id;
	}
	$pages['insurance'] = $ensure( (int) ( $pages['insurance'] ?? 0 ), 'pet-insurance', 'Pet Insurance', '[wag_and_tails landing="insurance"]' );
	$pages['ver']       = WT_VER;
	update_option( 'wt_seo_pages', $pages, false );
}

add_action(
	'admin_init',
	function () {
		$p = wt_seo_pages();
		if ( ( $p['ver'] ?? '' ) !== WT_VER ) {
			wt_seo_sync_pages();
		}
	}
);
add_action( 'update_option_wt_config', 'wt_seo_sync_pages' );
add_action( 'rest_api_init', function () { $p = wt_seo_pages(); if ( ( $p['ver'] ?? '' ) !== WT_VER && current_user_can( 'manage_options' ) ) { wt_seo_sync_pages(); } } ); // phpcs:ignore

/** What the current request is: home, cities, city (with city id), insurance or ''. */
function wt_seo_context() {
	static $ctx = null;
	if ( null !== $ctx ) {
		return $ctx;
	}
	$ctx = array( 'type' => '' );
	if ( is_admin() || ! did_action( 'wp' ) ) {
		$ctx = null;
		return array( 'type' => '' );
	}
	$app = (int) get_option( 'wt_page_id' );
	if ( is_front_page() || ( $app && is_page( $app ) ) ) {
		$ctx = array( 'type' => 'home' );
		return $ctx;
	}
	if ( is_singular( 'page' ) ) {
		$post = get_post( get_queried_object_id() );
		if ( $post && preg_match( '/\[wag_and_tails\s+landing="(\w+)"(?:\s+city="([\w-]+)")?/', $post->post_content, $m ) ) {
			$ctx = array( 'type' => $m[1], 'city' => $m[2] ?? '' );
		}
	}
	return $ctx;
}

/** Packages with a price in a city: [name, price, mrp, duration, pet, items]. */
function wt_city_packages( $city ) {
	$out = array();
	foreach ( wt_config()['packages'] as $p ) {
		$price = (float) ( $p['prices'][ $city ] ?? 0 );
		if ( $price <= 0 ) {
			continue;
		}
		$mrp   = is_array( $p['mrp'] ?? null ) ? (float) ( $p['mrp'][ $city ] ?? 0 ) : 0;
		$out[] = array(
			'id'    => $p['id'],
			'name'  => $p['name'],
			'price' => $price,
			'mrp'   => $mrp > $price ? $mrp : 0,
			'dur'   => (string) ( $p['duration'] ?? '' ),
			'pet'   => (string) ( $p['pet'] ?? 'Both' ),
			'items' => array_values( array_filter( (array) ( $p['items'] ?? array() ) ) ),
		);
	}
	usort( $out, function ( $a, $b ) { return $a['price'] <=> $b['price']; } ); // phpcs:ignore
	return $out;
}

function wt_seo_min_price( $city ) {
	$p = wt_city_packages( $city );
	return $p ? (int) $p[0]['price'] : 0;
}

function wt_inr( $n ) {
	return '₹' . number_format( (float) $n );
}

function wt_service_cities() {
	return array_values( array_filter( wt_config()['cities'], function ( $c ) { return ! empty( $c['service'] ); } ) ); // phpcs:ignore
}

/* ---------- server-rendered content (kept on screen by the app) ---------- */

function wt_seo_faq_city( $c ) {
	$n   = $c['name'];
	$min = wt_seo_min_price( $c['id'] );
	return array(
		array( 'How much does home pet grooming cost in ' . $n . '?', $min ? 'Home grooming packages in ' . $n . ' start from ' . wt_inr( $min ) . '. The price depends on the package you choose; every package and its price is listed on this page, and the price you see is the price you pay.' : 'Every package and its price for ' . $n . ' is listed on this page.' ),
		array( 'Do you groom both dogs and cats at home in ' . $n . '?', 'Yes. Our groomers groom dogs of all breeds and cats at your home in ' . $n . '. Choose your pet type and breed while booking so we send the right groomer and kit.' ),
		array( 'What does the groomer bring?', 'The groomer brings a full sanitised grooming kit: pet-safe shampoo and conditioner, dryer, clippers, scissors, nail clipper and towels. You only need to give us a little space and access to water.' ),
		array( 'Which areas of ' . $n . ' do you cover?', 'We cover ' . implode( ', ', array_slice( wt_city_areas( $c ), 0, 12 ) ) . ' and other areas of ' . $n . '. Pin your location while booking and we will confirm.' ),
		array( 'How do I pay?', 'You can pay online while booking, or pay after the service in cash or UPI. You get the booking confirmation on WhatsApp and email.' ),
		array( 'Can I book grooming for today?', wt_same_day_ok( $c['id'] ) ? 'Yes, same-day slots are available in ' . $n . ' when a groomer is free. Pick today\'s date and choose an open time.' : 'Online bookings in ' . $n . ' open from tomorrow. For an urgent groom, call or WhatsApp us and we will try to fit you in.' ),
	);
}

function wt_same_day_ok( $city ) {
	return in_array( $city, array_map( 'strtolower', (array) ( wt_config()['settings']['sameDayCities'] ?? array() ) ), true );
}

function wt_seo_faq_insurance() {
	$s     = wt_config()['settings'];
	$from  = (float) ( $s['insFrom'] ?? 0 );
	$part  = (string) ( $s['insPartner'] ?? '' );
	return array(
		array( 'What does pet insurance cover?', 'Pet insurance helps pay vet bills for illness, accidents and surgery for dogs and cats. Cover, waiting periods and exclusions depend on the plan; our advisor explains them before you buy.' ),
		array( 'How much does pet insurance cost?', $from ? 'Premiums start from ' . wt_inr( $from ) . ' per month. Your premium depends on your pet\'s age, breed and the cover you choose.' : 'Your premium depends on your pet\'s age, breed and the cover you choose.' ),
		array( 'Which insurance company do you work with?', $part ? 'We work with ' . $part . '. Our advisor helps you compare plans and complete the paperwork.' : 'Our partner advisor helps you compare plans and complete the paperwork.' ),
		array( 'Can I insure a cat or an older dog?', 'Yes, plans are available for dogs and cats. Age limits differ by plan; share your pet\'s details and the advisor will tell you which plans fit.' ),
		array( 'Do I have to buy after the call?', 'No. The callback is free and there is no obligation to buy.' ),
	);
}

function wt_seo_faq_html( $faq ) {
	$h = '<div class="seo-faq">';
	foreach ( $faq as $q ) {
		$h .= '<details><summary>' . esc_html( $q[0] ) . '</summary><p>' . esc_html( $q[1] ) . '</p></details>';
	}
	return $h . '</div>';
}

function wt_seo_city_links( $except = '' ) {
	$h = '';
	foreach ( wt_service_cities() as $c ) {
		$u = wt_seo_url( 'city', $c['id'] );
		if ( $u && $c['id'] !== $except ) {
			$h .= '<a href="' . esc_url( $u ) . '">Home pet grooming in ' . esc_html( $c['name'] ) . '</a>';
		}
	}
	return $h;
}

function wt_seo_pkg_table( $city ) {
	$pk = wt_city_packages( $city );
	if ( ! $pk ) {
		return '';
	}
	$h = '<div class="seo-pkgs">';
	foreach ( $pk as $p ) {
		$pet = 'Both' === $p['pet'] ? 'Dogs & cats' : $p['pet'] . 's';
		$h  .= '<div class="seo-pkg"><h3>' . esc_html( $p['name'] ) . '</h3><p class="seo-price"><b>' . esc_html( wt_inr( $p['price'] ) ) . '</b>' . ( $p['mrp'] ? ' <s>' . esc_html( wt_inr( $p['mrp'] ) ) . '</s>' : '' ) . '</p><p class="small">' . esc_html( trim( $pet . ( $p['dur'] ? ' · ' . ( is_numeric( $p['dur'] ) ? $p['dur'] . ' min' : $p['dur'] ) : '' ) ) ) . '</p>';
		if ( $p['items'] ) {
			$h .= '<ul>' . implode( '', array_map( function ( $i ) { return '<li>' . esc_html( $i ) . '</li>'; }, array_slice( $p['items'], 0, 10 ) ) ) . '</ul>'; // phpcs:ignore
		}
		$h .= '</div>';
	}
	return $h . '</div>';
}

/** Top (H1 + intro) and bottom blocks for a landing type. */
function wt_seo_blocks( $type, $city = '' ) {
	$s   = wt_config()['settings'];
	$tel = $s['phone'] ? $s['phone'] : '+91 73077 69104';
	if ( 'city' === $type ) {
		$c = wt_city( $city );
		if ( ! $c ) {
			return array( '', '' );
		}
		$n     = $c['name'];
		$areas = wt_city_areas( $c );
		$min   = wt_seo_min_price( $city );
		$rate  = (float) ( $c['gmbRating'] ?? 0 );
		$top   = '<div class="seo-top"><p class="eyebrow">Wag &amp; Tails · ' . esc_html( $n ) . '</p><h1>Home Pet Grooming in ' . esc_html( $n ) . '</h1>'
			. '<p class="lead">Professional dog and cat grooming at your doorstep in ' . esc_html( $n ) . '. A trained groomer comes to your home with a sanitised kit: bath, blow-dry, haircut, nail trim, ear cleaning and tick treatment' . ( $min ? ', from <b>' . esc_html( wt_inr( $min ) ) . '</b>' : '' ) . '. No travel, no cages, no stress.</p>'
			. '<ul class="seo-trust"><li>Trained, verified groomers</li><li>Sanitised kit for every visit</li><li>Pay online or after the service</li>' . ( $rate ? '<li>' . esc_html( number_format( $rate, 1 ) ) . '★ on Google' . ( ! empty( $c['gmbReviews'] ) ? ' (' . (int) $c['gmbReviews'] . ' reviews)' : '' ) . '</li>' : '' ) . '</ul>'
			. '<p class="seo-hint">Choose a package below to book your home grooming slot in ' . esc_html( $n ) . '.</p></div>';
		$bot   = '<div class="seo-bot wrap">'
			. '<section><h2>Areas we serve for home pet grooming in ' . esc_html( $n ) . '</h2><p>Our groomers visit homes across ' . esc_html( $n ) . '. Find your area below and book in two minutes.</p><ul class="seo-areas">'
			. implode( '', array_map( function ( $a ) use ( $n ) { return '<li>Home Pet Grooming in ' . esc_html( $a ) . ', ' . esc_html( $n ) . '</li>'; }, $areas ) ) // phpcs:ignore
			. '</ul></section>'
			. '<section><h2>Why pet parents in ' . esc_html( $n ) . ' choose Wag &amp; Tails</h2><div class="seo-why"><div><h3>Grooming at home</h3><p>Your pet stays calm in a place it knows. No car rides, no waiting in a salon.</p></div><div><h3>Trained groomers</h3><p>Breed-specific haircuts, gentle handling of nervous pets and careful nail and ear care.</p></div><div><h3>Hygiene first</h3><p>Tools are sanitised after every visit and we use pet-safe, pH-balanced products.</p></div><div><h3>Easy booking</h3><p>Pick a package, pin your home and choose a time. Confirmation comes on WhatsApp.</p></div></div></section>'
			. '<section><h2>Home pet grooming in ' . esc_html( $n ) . ': questions</h2>' . wt_seo_faq_html( wt_seo_faq_city( $c ) ) . '</section>'
			. ( ! empty( $c['gmbLink'] ) ? '<p><a href="' . esc_url( $c['gmbLink'] ) . '" rel="noopener" target="_blank">See Wag &amp; Tails ' . esc_html( $n ) . ' on Google</a></p>' : '' )
			. '<section><h2>Other cities</h2><div class="seo-links">' . wt_seo_city_links( $city ) . '</div></section>'
			. '<section><h2>More for your pet</h2><div class="seo-links">' . wt_seo_more_links() . '</div></section></div>';
		return array( $top, $bot );
	}
	if ( 'cities' === $type ) {
		$names = array_map( function ( $c ) { return $c['name']; }, wt_service_cities() ); // phpcs:ignore
		$top   = '<div class="seo-top"><p class="eyebrow">Book home grooming</p><h1>Home Pet Grooming Near You</h1><p class="lead">Choose your city to see grooming packages, prices and open time slots. Our groomers come to your home in ' . esc_html( implode( ', ', $names ) ) . '.</p></div>';
		$bot   = '<div class="seo-bot wrap"><section><h2>Home pet grooming cities</h2><div class="seo-links">' . wt_seo_city_links() . '</div></section><section><h2>More for your pet</h2><div class="seo-links">' . wt_seo_more_links() . '</div></section></div>';
		return array( $top, $bot );
	}
	if ( 'insurance' === $type ) {
		$part = (string) ( $s['insPartner'] ?? '' );
		$from = (float) ( $s['insFrom'] ?? 0 );
		$bot  = '<div class="seo-bot wrap"><section><h2>Pet insurance for dogs and cats' . ( $part ? ' with ' . esc_html( $part ) : '' ) . '</h2><p>A single surgery or hospital stay can cost tens of thousands of rupees. Pet insurance helps pay those vet bills, so you can choose the best treatment for your pet without worrying about the cost.' . ( $from ? ' Plans start from <b>' . esc_html( wt_inr( $from ) ) . ' per month</b>.' : '' ) . ' Fill in the short form above and our advisor will call you with plans that suit your pet\'s age and breed.</p></section>'
			. '<section><h2>Pet insurance: questions</h2>' . wt_seo_faq_html( wt_seo_faq_insurance() ) . '</section>'
			. '<section><h2>More for your pet</h2><div class="seo-links">' . wt_seo_more_links( 'insurance' ) . wt_seo_city_links() . '</div></section></div>';
		return array( '', $bot );
	}
	if ( 'home' === $type ) {
		$names = array_map( function ( $c ) { return $c['name']; }, wt_service_cities() ); // phpcs:ignore
		$bot   = '<div class="seo-bot wrap"><section><h2>Home pet grooming in your city</h2><p>Wag &amp; Tails brings professional dog and cat grooming to your doorstep in ' . esc_html( implode( ', ', $names ) ) . '. Choose your city to see packages and prices.</p><div class="seo-links">' . wt_seo_city_links() . '</div></section>'
			. '<section><h2>Shop pet products online</h2><p>Dog and cat winter jackets, beds and mats, harnesses, collars and leashes, shampoo and grooming products, food and treats, delivered across India.</p><div class="seo-links">' . wt_seo_shop_links() . '</div></section>'
			. '<section><h2>Pet insurance</h2><p>Cover for vet bills from illness, accidents and surgery' . ( ! empty( $s['insPartner'] ) ? ' with ' . esc_html( $s['insPartner'] ) : '' ) . ( ! empty( $s['insFrom'] ) ? ', from ' . esc_html( wt_inr( $s['insFrom'] ) ) . ' per month' : '' ) . '.</p><div class="seo-links">' . ( wt_seo_url( 'insurance' ) ? '<a href="' . esc_url( wt_seo_url( 'insurance' ) ) . '">Know more about pet insurance</a>' : '' ) . '</div></section></div>';
		return array( '', $bot );
	}
	return array( '', '' );
}

function wt_seo_shop_links() {
	$h = '';
	if ( function_exists( 'wc_get_page_permalink' ) ) {
		$h .= '<a href="' . esc_url( wc_get_page_permalink( 'shop' ) ) . '">Pet shop: all products</a>';
		$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => true ) );
		foreach ( is_array( $terms ) ? $terms : array() as $t ) {
			if ( 'uncategorized' !== $t->slug ) {
				$h .= '<a href="' . esc_url( get_term_link( $t ) ) . '">' . esc_html( html_entity_decode( $t->name ) ) . ' for dogs &amp; cats</a>';
			}
		}
	}
	return $h;
}

function wt_seo_more_links( $skip = '' ) {
	$h = '';
	if ( 'insurance' !== $skip && wt_seo_url( 'insurance' ) ) {
		$h .= '<a href="' . esc_url( wt_seo_url( 'insurance' ) ) . '">Pet insurance from ' . esc_html( wt_inr( wt_config()['settings']['insFrom'] ?? 0 ) ) . '/month</a>';
	}
	if ( function_exists( 'wc_get_page_permalink' ) ) {
		$h .= '<a href="' . esc_url( wc_get_page_permalink( 'shop' ) ) . '">Shop pet products</a>';
	}
	return $h;
}

function wt_seo_landing() {
	$ctx = wt_seo_context();
	return in_array( $ctx['type'], array( 'city', 'cities', 'insurance' ), true ) ? array( 'type' => $ctx['type'], 'city' => $ctx['city'] ?? '' ) : array();
}

/** Boot data for the app: landing info and page URLs. */
function wt_seo_boot( $landing = array() ) {
	$urls = array();
	foreach ( wt_service_cities() as $c ) {
		$u = wt_seo_url( 'city', $c['id'] );
		if ( $u ) {
			$urls[ $c['id'] ] = $u;
		}
	}
	return array(
		'landing'   => $landing,
		'cityUrls'  => $urls,
		'chooser'   => wt_seo_url( 'chooser' ),
		'insurance' => wt_seo_url( 'insurance' ),
		'areas'     => current_user_can( 'manage_options' ) ? array_combine( array_column( wt_config()['cities'], 'id' ), array_map( 'wt_city_areas', wt_config()['cities'] ) ) : null,
		'pages'     => current_user_can( 'manage_options' ) ? array( 'chooser' => wt_seo_url( 'chooser' ), 'insurance' => wt_seo_url( 'insurance' ) ) : null,
	);
}

/* ---------- titles, meta, Open Graph, structured data ---------- */

function wt_seo_plugin_active() {
	return defined( 'RANK_MATH_VERSION' ) || defined( 'WPSEO_VERSION' ) || defined( 'AIOSEO_VERSION' ) || defined( 'SEOPRESS_VERSION' );
}

/** [title, description, image] for the current request, or null to leave it to WordPress. */
function wt_seo_meta() {
	$ctx   = wt_seo_context();
	$s     = wt_config()['settings'];
	$names = array_map( function ( $c ) { return $c['name']; }, wt_service_cities() ); // phpcs:ignore
	$logo  = WT_URL . 'assets/logo.webp';
	switch ( $ctx['type'] ) {
		case 'home':
			return array( 'Home Pet Grooming at Your Doorstep | Pet Shop & Pet Insurance – Wag & Tails', 'Professional dog & cat grooming at home in ' . implode( ', ', array_slice( $names, 0, 6 ) ) . ' & more. Shop pet jackets, beds & grooming products online, and get pet insurance from ' . wt_inr( $s['insFrom'] ?? 250 ) . '/month.', $logo );
		case 'cities':
			return array( 'Book Home Pet Grooming Near You – Choose Your City | Wag & Tails', 'Book dog and cat grooming at home in ' . implode( ', ', $names ) . '. See packages, prices and open slots for your city.', $logo );
		case 'city':
			$c = wt_city( $ctx['city'] );
			if ( ! $c ) {
				return null;
			}
			$min   = wt_seo_min_price( $c['id'] );
			$areas = array_slice( wt_city_areas( $c ), 0, 3 );
			return array( 'Home Pet Grooming in ' . $c['name'] . ' | Dog & Cat Grooming at Home – Wag & Tails', 'Book home pet grooming in ' . $c['name'] . ( $min ? ' from ' . wt_inr( $min ) : '' ) . '. Dog & cat bath, haircut, nail trim & tick treatment at your doorstep' . ( $areas ? ' in ' . implode( ', ', $areas ) . ' & all areas' : '' ) . '. Trained groomers, sanitised kit.', $logo );
		case 'insurance':
			$part = (string) ( $s['insPartner'] ?? '' );
			return array( 'Pet Insurance for Dogs & Cats' . ( $part ? ' – ' . $part : '' ) . ( ! empty( $s['insFrom'] ) ? ' from ' . wt_inr( $s['insFrom'] ) . '/month' : '' ) . ' | Wag & Tails', 'Get pet insurance for your dog or cat' . ( $part ? ' with ' . $part : '' ) . '. Cover for vet bills, illness, accidents & surgery' . ( ! empty( $s['insFrom'] ) ? ', premiums from ' . wt_inr( $s['insFrom'] ) . ' per month' : '' ) . '. Free callback, no obligation.', $logo );
	}
	if ( function_exists( 'is_shop' ) && is_shop() ) {
		return array( 'Pet Shop Online – Dog & Cat Jackets, Beds, Harnesses & Grooming Products | Wag & Tails', 'Shop pet products online at Wag & Tails: winter jackets, beds & mats, harnesses, collars & leashes, shampoo, food and treats for dogs and cats. Delivery across India.', $logo );
	}
	if ( function_exists( 'is_product_category' ) && is_product_category() ) {
		$t    = get_queried_object();
		$name = html_entity_decode( $t->name );
		$desc = $t->description ? wp_strip_all_tags( $t->description ) : 'Buy ' . strtolower( $name ) . ' for dogs and cats online at Wag & Tails. Picked by our groomers, delivered across India.';
		return array( $name . ' for Dogs & Cats – Buy Online | Wag & Tails', wp_trim_words( $desc, 30, '' ), $logo );
	}
	if ( function_exists( 'is_product' ) && is_product() ) {
		$p    = wc_get_product( get_queried_object_id() );
		if ( ! $p ) {
			return null;
		}
		$desc = (string) $p->get_meta( 'rank_math_description' );
		if ( ! $desc ) {
			$desc = wp_strip_all_tags( $p->get_short_description() ? $p->get_short_description() : $p->get_description() );
		}
		$img = $p->get_image_id() ? wp_get_attachment_image_url( $p->get_image_id(), 'large' ) : $logo;
		$nm  = preg_replace( '/\s*\|.*$/', '', $p->get_name() );
		return array( $nm . ' | Buy Online – Wag & Tails', wp_trim_words( preg_replace( '/\s+/', ' ', $desc ), 28, '' ), $img );
	}
	return null;
}

add_filter(
	'pre_get_document_title',
	function ( $t ) {
		if ( wt_seo_plugin_active() ) {
			return $t;
		}
		$m = wt_seo_meta();
		return $m ? $m[0] : $t;
	},
	20
);

add_filter(
	'document_title_parts',
	function ( $parts ) {
		if ( ! wt_seo_plugin_active() && isset( $parts['site'] ) ) {
			$parts['site'] = WT_SEO_BRAND;
		}
		if ( ! wt_seo_plugin_active() && isset( $parts['tagline'] ) ) {
			$parts['tagline'] = 'Home Pet Grooming';
		}
		return $parts;
	}
);

add_action(
	'wp_head',
	function () {
		if ( wt_seo_plugin_active() || is_admin() ) {
			return;
		}
		$m   = wt_seo_meta();
		$url = '';
		if ( is_singular() ) {
			$url = get_permalink( get_queried_object_id() );
		} elseif ( function_exists( 'is_shop' ) && is_shop() ) {
			$url = wc_get_page_permalink( 'shop' );
		} elseif ( is_tax() || is_category() ) {
			$url = get_term_link( get_queried_object() );
		}
		if ( is_front_page() ) {
			$url = home_url( '/' );
		}
		if ( $m ) {
			echo '<meta name="description" content="' . esc_attr( $m[1] ) . '">' . "\n";
			echo '<meta property="og:type" content="' . ( function_exists( 'is_product' ) && is_product() ? 'product' : 'website' ) . '">' . "\n";
			echo '<meta property="og:site_name" content="Wag &amp; Tails">' . "\n";
			echo '<meta property="og:title" content="' . esc_attr( $m[0] ) . '">' . "\n";
			echo '<meta property="og:description" content="' . esc_attr( $m[1] ) . '">' . "\n";
			echo '<meta property="og:image" content="' . esc_url( $m[2] ) . '">' . "\n";
			echo '<meta property="og:locale" content="en_IN">' . "\n";
			if ( $url && ! is_wp_error( $url ) ) {
				echo '<meta property="og:url" content="' . esc_url( $url ) . '">' . "\n";
			}
			echo '<meta name="twitter:card" content="summary_large_image">' . "\n";
		}
		foreach ( wt_seo_schema() as $node ) {
			echo '<script type="application/ld+json">' . wp_json_encode( $node, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) . '</script>' . "\n";
		}
	},
	2
);

/* Pages of the shop with a sort/filter query are duplicates of the shop page. */
add_filter(
	'wp_robots',
	function ( $r ) {
		if ( ! wt_seo_plugin_active() && ( isset( $_GET['orderby'] ) || isset( $_GET['filter_size'] ) || isset( $_GET['add-to-cart'] ) ) ) { // phpcs:ignore
			$r['noindex'] = true;
			$r['follow']  = true;
		}
		return $r;
	}
);

function wt_seo_org() {
	$s     = wt_config()['settings'];
	$same  = array();
	if ( ! empty( $s['igHandle'] ) ) {
		$same[] = 'https://www.instagram.com/' . rawurlencode( $s['igHandle'] ) . '/';
	}
	return array(
		'@type'     => 'Organization',
		'@id'       => home_url( '/#org' ),
		'name'      => 'Wag & Tails Home Pet Groomers',
		'url'       => home_url( '/' ),
		'logo'      => WT_URL . 'assets/logo.webp',
		'telephone' => $s['phone'] ? $s['phone'] : '+91 73077 69104',
		'email'     => 'info@wagandtails.in',
		'sameAs'    => $same,
	);
}

function wt_seo_faq_schema( $faq ) {
	return array(
		'@context'   => 'https://schema.org',
		'@type'      => 'FAQPage',
		'mainEntity' => array_map(
			function ( $q ) {
				return array( '@type' => 'Question', 'name' => $q[0], 'acceptedAnswer' => array( '@type' => 'Answer', 'text' => $q[1] ) );
			},
			$faq
		),
	);
}

function wt_seo_schema() {
	$ctx = wt_seo_context();
	$out = array();
	$s   = wt_config()['settings'];
	if ( 'home' === $ctx['type'] ) {
		$out[] = array( '@context' => 'https://schema.org', '@graph' => array( wt_seo_org(), array( '@type' => 'WebSite', '@id' => home_url( '/#website' ), 'url' => home_url( '/' ), 'name' => 'Wag & Tails', 'publisher' => array( '@id' => home_url( '/#org' ) ), 'inLanguage' => 'en-IN' ) ) );
	} elseif ( 'city' === $ctx['type'] ) {
		$c = wt_city( $ctx['city'] );
		if ( $c ) {
			$url  = get_permalink( get_queried_object_id() );
			$pk   = wt_city_packages( $c['id'] );
			$biz  = array(
				'@context'    => 'https://schema.org',
				'@type'       => 'LocalBusiness',
				'@id'         => $url . '#business',
				'name'        => 'Wag & Tails Home Pet Grooming ' . $c['name'],
				'description' => 'Home pet grooming for dogs and cats in ' . $c['name'] . '. Groomers come to your home with a sanitised kit.',
				'url'         => $url,
				'image'       => WT_URL . 'assets/logo.webp',
				'telephone'   => $s['phone'] ? $s['phone'] : '+91 73077 69104',
				'priceRange'  => $pk ? wt_inr( $pk[0]['price'] ) . ' - ' . wt_inr( end( $pk )['price'] ) : '₹₹',
				'address'     => array( '@type' => 'PostalAddress', 'addressLocality' => $c['name'], 'addressCountry' => 'IN' ),
				'areaServed'  => array_merge( array( array( '@type' => 'City', 'name' => $c['name'] ) ), array_map( function ( $a ) use ( $c ) { return array( '@type' => 'Place', 'name' => $a . ', ' . $c['name'] ); }, wt_city_areas( $c ) ) ), // phpcs:ignore
				'parentOrganization' => array( '@id' => home_url( '/#org' ) ),
			);
			if ( ! empty( $c['gmbLink'] ) ) {
				$biz['sameAs'] = array( $c['gmbLink'] );
			}
			if ( $pk ) {
				$biz['hasOfferCatalog'] = array(
					'@type'           => 'OfferCatalog',
					'name'            => 'Home grooming packages in ' . $c['name'],
					'itemListElement' => array_map(
						function ( $p ) use ( $c ) {
							return array( '@type' => 'Offer', 'price' => (string) $p['price'], 'priceCurrency' => 'INR', 'itemOffered' => array( '@type' => 'Service', 'name' => $p['name'] . ' – home pet grooming in ' . $c['name'], 'serviceType' => 'Pet grooming' ) );
						},
						$pk
					),
				);
			}
			$out[] = $biz;
			$out[] = wt_seo_faq_schema( wt_seo_faq_city( $c ) );
			$out[] = array( '@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => array( array( '@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => home_url( '/' ) ), array( '@type' => 'ListItem', 'position' => 2, 'name' => 'Home Pet Grooming', 'item' => wt_seo_url( 'chooser' ) ), array( '@type' => 'ListItem', 'position' => 3, 'name' => $c['name'], 'item' => $url ) ) );
		}
	} elseif ( 'insurance' === $ctx['type'] ) {
		$out[] = wt_seo_faq_schema( wt_seo_faq_insurance() );
	}
	return $out;
}

/* Landing pages are not the main app page, but they run the app: keep the skin header/footer off. */
add_filter(
	'wt_skin_on',
	function ( $on ) {
		return $on && ! wt_is_app_page();
	}
);
