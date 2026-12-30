import { isOwnUpload, ownUploadOrNull } from './own-upload.js';

describe('own uploads', () => {
  it('accepts a file stored by our server', () => expect(isOwnUpload('/uploads/booking_ab-1_1700000000000_9f.jpg')).toBe(true));
  it.each(['https://evil.example/x.jpg', '//evil.example/x', '/uploads/../.env', '/uploads/a/b.jpg', '/uploads/x.jpg?u=1', 'javascript:alert(1)', 'file:///x.jpg', '', null, 5])(
    'refuses %p', (u) => expect(isOwnUpload(u)).toBe(false));
  it('treats nothing as no file and refuses other links', () => {
    expect([undefined, null, ''].map(ownUploadOrNull)).toEqual([null, null, null]);
    expect(() => ownUploadOrNull('https://evil.example/x.jpg')).toThrow('upload the file');
  });
});
