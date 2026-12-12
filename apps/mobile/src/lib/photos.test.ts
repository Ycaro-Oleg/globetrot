import { fitSize, readUpload, uploadPhoto } from './photos';

describe('photos', () => {
  it('shrinks only photos larger than the longest side allowed', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 2048, height: 1536 });
    expect(fitSize(1200, 800)).toBeNull();
  });

  it('reads the upload answer like the web does', () => {
    expect(readUpload(201, JSON.stringify({ id: 'abc' }))).toEqual({ id: 'abc' });
    expect(readUpload(201, 'not json')).toBe('failed');
    expect(readUpload(429, '')).toBe('tooMany');
    expect(readUpload(422, '')).toBe('unsupported');
    expect(readUpload(413, '')).toBe('unsupported');
    expect(readUpload(500, '')).toBe('failed');
  });

  it('re-encodes a large photo as a smaller JPEG and sends it with the bearer header', async () => {
    const { ImageManipulator } = jest.requireMock('expo-image-manipulator');
    const { File } = jest.requireMock('expo-file-system');
    const result = await uploadPhoto(
      { uri: 'file:///picked.jpg', width: 4000, height: 3000 },
      { authorization: 'Bearer t' },
    );
    expect(result).toEqual({ id: 'b3b0c2a4-0000-4000-8000-000000000001' });
    expect(ImageManipulator.manipulate().resize).toHaveBeenCalledWith({
      width: 2048,
      height: 1536,
    });
    expect(File).toHaveBeenCalledWith('file:///small.jpg');
    const upload = File.mock.results.at(-1).value.upload;
    expect(upload.mock.calls[0][0]).toMatch(/\/v1\/media$/);
    expect(upload.mock.calls[0][1].headers).toMatchObject({
      authorization: 'Bearer t',
      'content-type': 'image/jpeg',
    });
  });
});
