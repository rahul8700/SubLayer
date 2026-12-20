const SubProviders = (() => {
  const SUBTITLECAT_BASE = 'https://www.subtitlecat.com/';

  function parseHtml(html) {
    return new DOMParser().parseFromString(html, 'text/html');
  }

  async function fetchText(url, options) {
    const res = await fetch(url, options);
    if (res.status === 429) {
      throw Error('Rate limit reached (429). Wait a moment or switch provider.');
    }
    if (!res.ok) {
      throw Error(`Request failed (${res.status}).`);
    }
    return res.text();
  }

  async function fetchJson(url, options) {
    const res = await fetch(url, options);
    if (res.status === 429) {
      throw Error('Daily or rate limit reached (429). Try again later or switch provider.');
    }
    if (res.status === 401 || res.status === 403) {
      throw Error(`Invalid or unauthorized API key (${res.status}).`);
    }
    if (!res.ok) {
      throw Error(`API error (${res.status}).`);
    }
    return res.json();
  }

  async function searchSubtitleCat(query) {
    const url = `${SUBTITLECAT_BASE}index.php?search=${encodeURIComponent(query)}`;
    const html = await fetchText(url);
    const doc = parseHtml(html);
    const seen = new Set();
    const items = [];
    for (const tr of doc.querySelectorAll('.sub-table tr')) {
      const link = tr.querySelector('a[href*="subs/"]');
      if (!link) continue;
      const href = link.getAttribute('href');
      const detailUrl = new URL(href, SUBTITLECAT_BASE).href;
      if (seen.has(detailUrl)) continue;
      seen.add(detailUrl);

      const td = link.closest('td');
      const title = link.textContent.trim();
      const rawCell = td ? td.textContent.replace(/\s+/g, ' ').trim() : title;
      const note = rawCell.slice(title.length).trim();
      const metrics = [...tr.querySelectorAll('.sub-table__metric-value')]
        .map(el => el.textContent.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      const meta = [note, ...metrics.slice(0, 3)].filter(Boolean).join(' · ');
      items.push({ provider: 'subtitlecat', title, meta, detailUrl });
      if (items.length >= 15) break;
    }
    return items;
  }

  async function inspectSubtitleCat(detailUrl) {
    const html = await fetchText(detailUrl);
    const doc = parseHtml(html);
    const options = [];
    const seen = new Set();

    for (const a of doc.querySelectorAll('a[id^="download_"][href]')) {
      const lang = a.id.replace(/^download_/, '').trim();
      const srtUrl = new URL(a.getAttribute('href'), SUBTITLECAT_BASE).href;
      if (seen.has(srtUrl)) continue;
      seen.add(srtUrl);
      const spans = a.closest('.sub-single')?.querySelectorAll('span');
      const label = spans && spans.length >= 2 ? spans[1].textContent.trim() : lang.toUpperCase();
      options.push({ lang, label, srtUrl });
    }

    const origBtn = doc.querySelector('button[onclick*="translate_from_server_folder"]');
    if (origBtn) {
      const match = /translate_from_server_folder\(\s*'[^']*'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/.exec(
        origBtn.getAttribute('onclick') || ''
      );
      if (match) {
        const [, filename, folder] = match;
        const path = `${folder.replace(/\/?$/, '/')}${filename.replace(/^\//, '')}`;
        const srtUrl = new URL(path, SUBTITLECAT_BASE).href;
        if (!seen.has(srtUrl)) {
          options.unshift({ lang: 'orig', label: 'Original', srtUrl });
        }
      }
    }
    return options;
  }

  function extractEpisodeInfo(query) {
    const m = /(?:^|\s)s(\d{1,2})e(\d{1,2})\b/i.exec(query);
    if (!m) return { clean: query.trim(), season: null, episode: null };
    return {
      clean: query.replace(m[0], ' ').replace(/\s+/g, ' ').trim(),
      season: Number(m[1]),
      episode: Number(m[2])
    };
  }

  async function resolveImdbId(title) {
    if (/^tt\d+$/i.test(title.trim())) return title.trim().toLowerCase();
    const q = encodeURIComponent(title);
    const urls = [
      `https://v3-cinemeta.strem.io/catalog/movie/top/search=${q}.json`,
      `https://v3-cinemeta.strem.io/catalog/series/top/search=${q}.json`
    ];
    const settled = await Promise.allSettled(urls.map(u => fetchJson(u)));
    for (const res of settled) {
      const meta = res.status === 'fulfilled' && res.value?.metas?.[0];
      if (meta?.imdb_id) return meta.imdb_id;
      if (meta?.id && /^tt\d+$/i.test(meta.id)) return meta.id;
    }
    return null;
  }

  async function searchWyzie(query, lang, apiKey) {
    if (!apiKey) throw Error('Enter your free Wyzie API key (from sub.wyzie.io).');
    const { clean, season, episode } = extractEpisodeInfo(query);
    const imdbId = await resolveImdbId(clean);
    if (!imdbId) throw Error('No matching movie/show found. Try an IMDb ID like tt1375666.');

    const params = new URLSearchParams({ id: imdbId, format: 'srt', key: apiKey });
    if (lang && lang !== 'all' && lang !== 'orig') params.set('language', lang);
    if (season != null && episode != null) {
      params.set('season', String(season));
      params.set('episode', String(episode));
    }
    const data = await fetchJson(`https://sub.wyzie.io/search?${params.toString()}`);
    if (!Array.isArray(data)) return [];
    return data.slice(0, 15).map((item, i) => ({
      provider: 'wyzie',
      title: `${item.media || clean} (${item.display || item.language || 'Subtitle'})`,
      meta: [item.source, item.format, item.isHearingImpaired ? 'HI' : ''].filter(Boolean).join(' · ') || `Result ${i + 1}`,
      srtUrl: item.url,
      fileName: `${(item.media || clean).replace(/[^\w.-]+/g, '_')}.${item.language || 'sub'}.srt`
    }));
  }

  async function searchOpenSubtitles(query, lang, apiKey) {
    if (!apiKey) throw Error('Enter your free OpenSubtitles API key (from opensubtitles.com).');
    const params = new URLSearchParams({ query: query.trim() });
    if (lang && lang !== 'all' && lang !== 'orig') params.set('languages', lang);
    const json = await fetchJson(`https://api.opensubtitles.com/api/v1/subtitles?${params.toString()}`, {
      headers: {
        'Api-Key': apiKey,
        'User-Agent': 'SubLayer v1.3.0'
      }
    });
    const list = Array.isArray(json?.data) ? json.data : [];
    return list
      .filter(row => row?.attributes?.files?.[0]?.file_id)
      .slice(0, 15)
      .map(row => {
        const a = row.attributes;
        const f = a.files[0];
        return {
          provider: 'opensubtitles',
          title: a.feature_details?.title || f.file_name || query,
          meta: [a.language?.toUpperCase(), f.file_name].filter(Boolean).join(' · '),
          fileId: f.file_id,
          fileName: f.file_name || `${query}.srt`
        };
      });
  }

  async function downloadOpenSubtitle(fileId, apiKey) {
    const json = await fetchJson('https://api.opensubtitles.com/api/v1/download', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Api-Key': apiKey,
        'User-Agent': 'SubLayer v1.3.0'
      },
      body: JSON.stringify({ file_id: fileId })
    });
    if (!json?.link) throw Error('No download link returned by OpenSubtitles.');
    return fetchText(json.link);
  }

  async function search(provider, query, lang, apiKey) {
    const q = query.trim();
    if (!q) throw Error('Enter a movie or show name first.');
    if (provider === 'wyzie') return searchWyzie(q, lang, apiKey);
    if (provider === 'opensubtitles') return searchOpenSubtitles(q, lang, apiKey);
    return searchSubtitleCat(q);
  }

  return {
    search,
    inspectSubtitleCat,
    downloadOpenSubtitle,
    fetchText
  };
})();
