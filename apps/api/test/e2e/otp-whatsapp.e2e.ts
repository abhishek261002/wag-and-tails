// Login codes on WhatsApp: the API asks the website, the website sends the approved template. The call to Meta is
// intercepted on the local site, so nothing leaves this computer. Needs an API started with OTP_PROVIDER=whatsapp:
//   E2E_API=http://127.0.0.1:3002/api/v1 E2E_WHATSAPP=1 npx jest -c jest.e2e.config.js otp-whatsapp
import { api, preflight, sql, wp, wpJson } from './helpers';

const run = process.env.E2E_WHATSAPP ? describe : describe.skip;
const ten = `96${String(Date.now()).slice(-8)}`;
const PHONE = `+91${ten}`;

const MU = `<?php add_filter( 'pre_http_request', function ( $pre, $args, $url ) {
  if ( false === strpos( $url, 'graph.facebook.com' ) ) { return $pre; }
  if ( get_option( 'wt_e2e_wa_fail' ) ) { return array( 'response' => array( 'code' => 400, 'message' => 'Bad' ), 'headers' => array(), 'cookies' => array(), 'body' => '{"error":{"message":"no such template"}}' ); }
  update_option( 'wt_e2e_wa', json_decode( $args['body'], true ) );
  return array( 'response' => array( 'code' => 200, 'message' => 'OK' ), 'headers' => array(), 'cookies' => array(), 'body' => '{"messages":[{"id":"wamid.e2e"}]}' );
}, 10, 3 );`;

run('login codes on WhatsApp', () => {
  beforeAll(async () => {
    await preflight();
    // Only ever overwrite the settings after a good copy of them has been kept.
    wp(`$c = get_option( 'wt_config' ); if ( ! is_array( $c ) || empty( $c['settings'] ) ) { fwrite( STDERR, 'wt_config is not set up' ); exit( 1 ); }
      update_option( 'wt_e2e_config_backup', $c, false );
      $c['settings']['waMode'] = 'cloud'; $c['settings']['waPhoneId'] = '111'; $c['settings']['waToken'] = 'test-token'; $c['settings']['waLang'] = 'en'; $c['settings']['waTemplates']['otp'] = 'wt_login_code'; update_option( 'wt_config', $c );
      wp_mkdir_p( WPMU_PLUGIN_DIR ); file_put_contents( WPMU_PLUGIN_DIR . '/wt-e2e-wa.php', base64_decode( '${Buffer.from(MU).toString('base64')}' ) );`);
  });
  afterAll(() => {
    wp(`@unlink( WPMU_PLUGIN_DIR . '/wt-e2e-wa.php' ); $b = get_option( 'wt_e2e_config_backup' ); if ( is_array( $b ) && ! empty( $b['settings'] ) ) { update_option( 'wt_config', $b, false ); } delete_option( 'wt_e2e_config_backup' ); delete_option( 'wt_e2e_wa' ); delete_option( 'wt_e2e_wa_fail' );`);
    sql(`delete from otp_tokens where phone='${PHONE}'`);
  });

  it('sends the code with the login template and never puts it in the answer', async () => {
    const r = await api(null, 'POST', '/auth/otp/request', { phone: PHONE });
    expect(r.s).toBe(200);
    expect(r.b).toEqual({});
    const code = sql(`select otp from otp_tokens where phone='${PHONE}' and not used order by created_at desc limit 1`);
    const sent = wpJson(`get_option( 'wt_e2e_wa' )`);
    expect(sent.to).toBe(`91${ten}`);
    expect(sent.template.name).toBe('wt_login_code');
    expect(sent.template.components).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: code }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
    ]);
    // And it signs in: a new number is told to sign up.
    expect((await api(null, 'POST', '/auth/partner/otp/verify', { phone: PHONE, otp: code })).b).toMatchObject({ isNewUser: true });
  });

  it('when WhatsApp refuses, says so and leaves no usable code', async () => {
    wp(`update_option( 'wt_e2e_wa_fail', 1 );`);
    const r = await api(null, 'POST', '/auth/otp/request', { phone: PHONE });
    expect(r.s).toBe(503);
    expect(r.b.message).toMatch(/WhatsApp/);
    expect(sql(`select count(*) from otp_tokens where phone='${PHONE}' and not used`)).toBe('0');
  });
});
