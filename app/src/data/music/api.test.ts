import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Parser } from 'youtubei.js';

const executeMock = vi.fn();
const getUpNextMock = vi.fn();
const searchMock = vi.fn();

vi.mock('@/playback/youtube/innertube', () => ({
  getInnertube: vi.fn(),
  getMusicClient: vi.fn(async () => ({
    actions: { execute: executeMock },
    music: { getUpNext: getUpNextMock, search: searchMock },
  })),
  getSignedInnertube: vi.fn(),
}));

import { fetchAudioVersion, fetchHome } from './api';

const homeFixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../../fixtures/innertube/browse-home.json', import.meta.url)), 'utf8'),
);

describe('fetchHome', () => {
  beforeEach(() => {
    executeMock.mockReset();
  });

  it('loads home shelves and continuations even when MusicGridCarouselShelfView is present', async () => {
    const firstPage = structuredClone(homeFixture);
    const carousel =
      firstPage.contents.singleColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer.contents[0];
    firstPage.contents.singleColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer.contents.unshift({
      musicGridCarouselShelfViewModel: {
        header: { sectionHeaderViewModel: { headline: { content: 'Speed dial' } } },
        contents: [{ unknownGridItemViewModel: { title: 'Ignored' } }],
      },
    });

    const secondPage = {
      continuationContents: {
        sectionListContinuation: {
          contents: [
            {
              musicGridCarouselShelfViewModel: {
                header: { sectionHeaderViewModel: { headline: { content: 'More' } } },
                contents: [{ unknownGridItemViewModel: { title: 'Ignored' } }],
              },
            },
            carousel,
          ],
        },
      },
    };

    executeMock
      .mockResolvedValueOnce(Parser.parseResponse(firstPage))
      .mockResolvedValueOnce(Parser.parseResponse(secondPage));

    const page1 = await fetchHome();
    expect(executeMock).toHaveBeenCalledWith('/browse', { browseId: 'FEmusic_home', client: 'YTMUSIC', parse: true });
    expect(page1.data.length).toBeGreaterThan(1);
    expect(page1.next).not.toBeNull();

    const page2 = await page1.next!();
    expect(executeMock).toHaveBeenNthCalledWith(2, '/browse', {
      continuation: expect.any(String),
      client: 'YTMUSIC',
      parse: true,
    });
    expect(page2.data.length).toBe(1);
    expect(page2.next).toBeNull();
  });
});

describe('fetchAudioVersion', () => {
  beforeEach(() => {
    getUpNextMock.mockReset();
    searchMock.mockReset();
  });

  it('returns null without searching when the track is already an official audio song', async () => {
    getUpNextMock.mockResolvedValueOnce({
      contents: [
        {
          type: 'PlaylistPanelVideo',
          video_id: 'Gy_ExjhjA-4',
          title: 'Kings & Queens',
          artists: [{ name: 'Ava Max', channel_id: 'UC_AVA' }],
          album: { name: 'Heaven & Hell', id: 'MPREb_1' },
          duration: { seconds: 163 },
          thumbnail: [{ url: 'https://img/cover.jpg', width: 120, height: 120 }],
          endpoint: {
            payload: {
              watchEndpointMusicSupportedConfigs: {
                watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' },
              },
            },
          },
        },
      ],
    });

    await expect(fetchAudioVersion('Gy_ExjhjA-4')).resolves.toBeNull();
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('resolves an official music video to its credited song and rejects uncredited knockoffs', async () => {
    getUpNextMock.mockResolvedValueOnce({
      contents: [
        {
          type: 'PlaylistPanelVideo',
          video_id: 'jH1RNk8954Q',
          title: 'Kings & Queens',
          artists: [{ name: 'Ava Max', channel_id: 'UC_AVA' }],
          album: null,
          duration: { seconds: 162 },
          thumbnail: [{ url: 'https://img/video.jpg', width: 320, height: 180 }],
          endpoint: {
            payload: {
              watchEndpointMusicSupportedConfigs: {
                watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_OMV' },
              },
            },
          },
        },
      ],
    });
    searchMock.mockResolvedValueOnce({
      songs: {
        contents: [
          {
            type: 'MusicResponsiveListItem',
            id: 'WOu_TW0F2rw',
            item_type: 'song',
            title: 'Kings & Queens',
            artists: [],
            flex_columns: [
              { title: { text: 'Kings & Queens' } },
              { title: { text: 'KIZZT • KIZZT • 2:40' } },
            ],
            album: { name: 'KIZZT', id: 'MPREb_FAKE' },
            duration: { seconds: 160 },
          },
          {
            type: 'MusicResponsiveListItem',
            id: 'Gy_ExjhjA-4',
            item_type: 'song',
            title: 'Kings & Queens',
            artists: [{ name: 'Ava Max', channel_id: 'UC_AVA' }],
            album: { name: 'Heaven & Hell', id: 'MPREb_REAL' },
            duration: { seconds: 163 },
          },
        ],
      },
    });

    const result = await fetchAudioVersion('jH1RNk8954Q');
    expect(result?.videoId).toBe('Gy_ExjhjA-4');
    expect(result?.artists[0]?.name).toBe('Ava Max');
  });
});
