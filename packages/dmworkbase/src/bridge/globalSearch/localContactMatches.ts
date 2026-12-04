import { ChannelTypePerson } from "wukongimjssdk";
import { pinyin } from "pinyin-pro";
import type { Contacts } from "../../Service/DataSource/DataSource";

/** Wire shape of a Contacts-tab friend entry (subset used by TabContacts). */
export interface LocalContactMatch {
  channel_id: string;
  channel_type: number;
  channel_name: string;
  channel_remark: string;
}

interface IndexEntry {
  name: string;
  remark: string;
  namePinyin: string;
  nameInitials: string;
  remarkPinyin: string;
  remarkInitials: string;
  value: LocalContactMatch;
}

const PINYIN_KEYWORD = /^[a-z]+$/i;

// contactsList is replaced wholesale by contactsSync(), so a WeakMap keyed
// by the array reference invalidates itself without an explicit listener.
const indexCache = new WeakMap<Contacts[], IndexEntry[]>();

function toPinyinPair(text: string): { full: string; initials: string } {
  if (!text) {
    return { full: "", initials: "" };
  }
  const syllables = pinyin(text, { toneType: "none", type: "array" });
  const normalized = syllables.map((syllable) =>
    String(syllable).toLowerCase().replace(/[^a-z0-9]/g, "")
  );
  return {
    full: normalized.join(""),
    initials: normalized.map((syllable) => syllable.charAt(0)).join(""),
  };
}

function buildIndex(contacts: Contacts[]): IndexEntry[] {
  const cached = indexCache.get(contacts);
  if (cached) {
    return cached;
  }
  const entries: IndexEntry[] = [];
  const seen = new Set<string>();
  for (const contact of contacts) {
    const uid = contact?.uid;
    if (!uid || seen.has(uid)) {
      continue;
    }
    seen.add(uid);
    const name = (contact.name || uid).trim();
    const remark = (contact.remark || "").trim();
    const namePinyin = toPinyinPair(name);
    const remarkPinyin = toPinyinPair(remark);
    entries.push({
      name,
      remark,
      namePinyin: namePinyin.full,
      nameInitials: namePinyin.initials,
      remarkPinyin: remarkPinyin.full,
      remarkInitials: remarkPinyin.initials,
      value: {
        channel_id: uid,
        channel_type: ChannelTypePerson,
        // Mirrors the server path: tab-contacts renders channel_name, and
        // GlobalSearchVM lets a remark override the display name.
        channel_name: remark || name,
        channel_remark: remark,
      },
    });
  }
  indexCache.set(contacts, entries);
  return entries;
}

function matchesEntry(entry: IndexEntry, raw: string, pinyinKeyword: string): boolean {
  const lower = raw.toLowerCase();
  if (
    entry.name.toLowerCase().includes(lower) ||
    (!!entry.remark && entry.remark.toLowerCase().includes(lower))
  ) {
    return true;
  }
  if (!pinyinKeyword) {
    return false;
  }
  // Deliberately prefix/substring matching over the pre-computed syllables
  // instead of pinyin-pro's fuzzy `match`: its "any" precision lets a short
  // latin query span non-adjacent letters ("ali" would hit 老李/laoli),
  // which makes the contacts tab noisy for ordinary latin names.
  return (
    entry.namePinyin.includes(pinyinKeyword) ||
    entry.nameInitials.includes(pinyinKeyword) ||
    (!!entry.remark &&
      (entry.remarkPinyin.includes(pinyinKeyword) ||
        entry.remarkInitials.includes(pinyinKeyword)))
  );
}

/**
 * Find local contacts whose name or remark matches the keyword.
 *
 * The contacts page already searches its own local index by name, full
 * pinyin and initials; the global search contacts tab only consumes the
 * server's /search/global friends branch, which has no pinyin matching.
 * This helper gives the global search the same reach for the contacts the
 * client already knows about.
 */
export function matchLocalContacts(
  keyword: string | undefined,
  contacts: Contacts[] | undefined,
  currentUid?: string
): LocalContactMatch[] {
  const raw = (keyword || "").trim();
  if (!raw || !contacts?.length) {
    return [];
  }
  const pinyinKeyword = PINYIN_KEYWORD.test(raw) ? raw.toLowerCase() : "";
  return buildIndex(contacts)
    .filter((entry) => {
      if (currentUid && entry.value.channel_id === currentUid) {
        return false;
      }
      return matchesEntry(entry, raw, pinyinKeyword);
    })
    .map((entry) => entry.value);
}

/**
 * Append local matches to the server's contacts result, de-duplicating by
 * uid. Returns the original array when nothing new was found so callers can
 * keep the previous reference (and avoid a re-render).
 */
export function mergeLocalContactMatches(
  friends: any[] | undefined,
  keyword: string | undefined,
  contacts: Contacts[] | undefined,
  currentUid?: string
): any[] | undefined {
  const matches = matchLocalContacts(keyword, contacts, currentUid);
  if (matches.length === 0) {
    return friends;
  }
  const seen = new Set((friends || []).map((friend) => friend?.channel_id));
  const additions = matches.filter((entry) => !seen.has(entry.channel_id));
  if (additions.length === 0) {
    return friends;
  }
  return [...(friends || []), ...additions];
}
