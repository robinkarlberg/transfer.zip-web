// Reads and writes audio tags in the browser with music-metadata.
// The library is imported on demand, so it is only downloaded when an audio file is picked.

export const AUDIO_TAG_FIELDS = [
  { key: 'title', label: 'Title' },
  { key: 'artist', label: 'Artist' },
  { key: 'album', label: 'Album' },
  { key: 'year', label: 'Year', numeric: true },
  { key: 'trackNumber', label: 'Track', numeric: true },
  { key: 'genres', label: 'Genre', list: true },
];

const LIST_SEPARATOR = '; ';

// Formats which carry their tags in ID3; an MP3 in which no audio frame was recognized has no container name
const ID3_CONTAINERS = /^(MPEG|ADTS|WAVE)|^$/;

function toText(field, value) {
  if (value == null) return '';
  return field.list ? value.join(LIST_SEPARATOR) : String(value);
}

function fromText(field, text) {
  const value = text.trim();
  if (value === '') return null; // null removes the tag
  if (field.list) {
    return value.split(';').map(item => item.trim()).filter(Boolean);
  }
  if (field.numeric) {
    if (!/^\d+$/.test(value)) throw new Error(`${field.label} must be a number`);
    return Number(value);
  }
  return value;
}

const ID3V1_SIZE = 128;

// Removes a trailing ID3v1 tag, which is not updated and would bring back a field which was removed
function withoutId3v1(data, expected) {
  const tag = data.subarray(data.length - ID3V1_SIZE);
  const found = expected && data.length > ID3V1_SIZE && tag[0] === 0x54 && tag[1] === 0x41 && tag[2] === 0x47; // "TAG"
  return found ? data.subarray(0, data.length - ID3V1_SIZE) : data;
}

// A comment or lyrics read from an old tag may hold a language which is not a language code
function withValidLanguage(entries) {
  return entries?.map(({ language, ...entry }) => /^[a-z]{3}$/i.test(language ?? '') ? { language, ...entry } : entry);
}

/**
 * @param {Blob} file
 * @returns {Promise<{metadata: object, values: Record<string, string>}>} parsed metadata, and the editable fields as text
 */
export async function readAudioTags(file) {
  const { parseBlob } = await import('music-metadata');
  const metadata = await parseBlob(file);
  const values = {};
  for (const field of AUDIO_TAG_FIELDS) {
    values[field.key] = toText(field, metadata.common[field.key]);
  }
  return { metadata, values };
}

/**
 * @param {Blob} file the file as picked
 * @param {object} metadata as returned by readAudioTags
 * @param {Record<string, string>} values the edited fields
 * @returns {Promise<Uint8Array>} the file with the edited tags, the audio is left as it is
 */
export async function writeAudioTags(file, metadata, values) {
  const { parseBlob, updateBuffer } = await import('music-metadata');
  const common = metadata.common;

  // Only the fields which were changed are written, every other tag is kept
  const changes = {};
  for (const field of AUDIO_TAG_FIELDS) {
    if (values[field.key] !== toText(field, common[field.key])) {
      changes[field.key] = fromText(field, values[field.key]);
    }
  }
  if ('artist' in changes && common.artists) {
    changes.artists = null; // the list of artists would contradict the new artist
  }
  if (changes.trackNumber != null && common.trackTotal != null) {
    changes.trackTotal = common.trackTotal; // a total stored with the number, as in "3/12", is kept
  }

  const tagTypes = metadata.format.tagTypes ?? [];
  const container = metadata.format.container ?? '';
  const isId3 = ID3_CONTAINERS.test(container) && tagTypes.every(type => type !== 'vorbis' && type !== 'iTunes');
  const has = type => tagTypes.includes(type);

  // The tags which were read from the file, with the changes applied
  const allTags = () => {
    const { chapters, ...tags } = common;
    if ('year' in changes) {
      delete tags.date; // a date takes precedence over the year
    }
    tags.comments = withValidLanguage(tags.comments);
    tags.lyrics = withValidLanguage(tags.lyrics);
    return { ...tags, ...changes };
  };

  if (container === 'FLAC') {
    // A FLAC file is tagged with Vorbis comments: an ID3 tag in front of it would keep the old values.
    // Such a tag is removed, and what was read from it moves to the Vorbis comments.
    const hasId3 = tagTypes.some(type => type.startsWith('ID3'));
    const data = await updateBuffer(file, hasId3 ? allTags() : changes, { stripFlacId3: hasId3 });
    return withoutId3v1(data, has('ID3v1'));
  }

  // An ID3v2.2 or ID3v2.3 tag is replaced by ID3v2.4, holding the tags which were read from the file.
  // The same goes for a file which only has an ID3v1 tag.
  const replaceId3 = () => updateBuffer(file, allTags(), { replaceId3: true });

  if (isId3 && (has('ID3v2.2') || has('ID3v2.3') || (has('ID3v1') && !has('ID3v2.4')))) {
    return replaceId3();
  }

  // A trailing ID3v1 tag is not updated, and would bring back a field which was removed.
  // It is removed, and the fields which only that tag holds are written to the ID3v2.4 tag.
  const dropId3v1 = isId3 && has('ID3v1') && file.size > ID3V1_SIZE;
  if (dropId3v1) {
    const { common: other } = await parseBlob(file.slice(0, file.size - ID3V1_SIZE), { duration: false, skipCovers: true });
    for (const key of [...AUDIO_TAG_FIELDS.map(field => field.key), 'comments']) {
      if (!(key in changes) && common[key] != null && other[key] == null) changes[key] = common[key];
    }
  }

  let data;
  try {
    data = await updateBuffer(file, changes);
  } catch (err) {
    // An ID3v2.4 tag with header flags or an extended header is not edited in place
    if (!isId3 || err.name !== 'UnsupportedFeatureError') throw err;
    return replaceId3();
  }
  return withoutId3v1(data, dropId3v1);
}
