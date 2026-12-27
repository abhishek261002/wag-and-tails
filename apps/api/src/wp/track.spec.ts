import { TrackController } from './track.controller';

describe('the tracking page a website customer opens from WhatsApp', () => {
  const show = async (status: string) => {
    const b = { status, startOtp: '4821', endOtp: '7310', partner: null, address: null };
    return (await new TrackController({ booking: { findUnique: jest.fn(async () => b) } } as any, {} as any).data('abcdefghijkl')).code;
  };

  it('shows the start code only once the groomer is coming, and the end code only during the groom', async () => {
    for (const s of ['confirmed', 'needs_partner', 'assigned', 'completed', 'cancelled']) expect(await show(s)).toBeNull();
    expect(await show('partner_on_the_way')).toEqual({ kind: 'start', value: '4821' });
    expect(await show('arrived')).toEqual({ kind: 'start', value: '4821' });
    expect(await show('in_progress')).toEqual({ kind: 'end', value: '7310' });
  });

  it('puts the code on the page', () => {
    const send = jest.fn(); const res: any = { header: () => res, send };
    new TrackController({} as any, {} as any).page('abcdefghijkl', res);
    const html = send.mock.calls[0][0] as string;
    expect(html).toContain('id="code"');
    // The page's own script must at least parse.
    expect(() => new Function(html.split('<script>')[1]!.split('</script>')[0]!)).not.toThrow();
  });
});
