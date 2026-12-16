import { fireEvent, screen } from '@testing-library/react-native';
import { ShareCard } from '../components/share-card';
import { renderApp } from './render';

const mockShareAsync = jest.fn(async () => undefined);
const mockDownload = jest.fn(async () => ({ uri: 'file:///cache/globetrot-story.png' }));

jest.mock('expo-sharing', () => ({
  shareAsync: (...args: unknown[]) => mockShareAsync(...(args as [])),
}));
jest.mock('expo-file-system', () => {
  class MockFile {
    exists = false;
    delete() {}
    static downloadFileAsync = (...args: unknown[]) => mockDownload(...(args as []));
  }
  return { File: MockFile, Paths: { cache: 'file:///cache/' } };
});
jest.mock('../lib/session', () => ({
  useSession: () => ({
    api: {
      GET: jest.fn(async () => ({
        data: { slug: 'abc123', showAmounts: false, showPlaces: false },
      })),
    },
  }),
}));

describe('share card', () => {
  it('hands the stories image of the public link to the share sheet', async () => {
    await renderApp(<ShareCard tripId="t1" title="Lisboa" />, 'pt-BR');
    await fireEvent.press(await screen.findByRole('button', { name: 'Imagem para stories' }));
    expect(mockDownload).toHaveBeenCalledWith(
      expect.stringMatching(/\/t\/abc123\/story$/),
      expect.anything(),
    );
    expect(mockShareAsync).toHaveBeenCalledWith(
      'file:///cache/globetrot-story.png',
      expect.objectContaining({ mimeType: 'image/png' }),
    );
  });
});
