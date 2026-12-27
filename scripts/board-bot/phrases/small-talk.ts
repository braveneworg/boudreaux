/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What a bot says whatever the topic. Phrases are read as `TopicWords` are; `<name>` is a member. */

/** Ends a message by asking one member. */
export const TO_ONE_MEMBER: readonly string[] = [
  '{Curious|Wondering} what you think, @<name>.',
  '@<name>, {your turn|over to you}.',
  '{Looking at you|This one is for you}, @<name>.',
  '@<name> {knows|will have} {a better answer|a story about this}.',
];

/** A sentence that answers a message. */
export const REPLIES: readonly string[] = [
  '{Same here|Exactly this|Yes, this}, {all of it|every word}.',
  '{Agreed|Hard agree}, {and I would add one thing: patience|though I got there slowly}.',
  'I {had not|never} thought of it {that way|like that}, {thank you|now I will}.',
  '{Hm|Well}, I {hear it the other way round|am not so sure}, {but I see it|and I like that we differ}.',
  '{Good|Great|Fair} {question|point}. {I need a day to think|Let me check the shelf}.',
  '{Trying this|Doing exactly that} {tonight|this weekend}, {I will report back|wish me luck}.',
  'You {talked me into it|sold me}, {again|and my shelf is full}.',
  '{This made my day|I laughed out loud}, {thanks|please post more}.',
  'My {neighbor|cat|roommate} {disagrees|agrees}, {for the record|strongly}.',
  '{Seconded|Plus one}. {More people should say it|It needed saying}.',
  '{Wait|Hold on}, {is that allowed|you can do that}?',
  'I {wrote this down|saved this}, {it is that good|for a slow day}.',
  '{The second one|The first one}, {every time|no contest}.',
  '{Not yet|Almost}. {Ask me again in a week|I am saving it for a long drive}.',
  'I {came back|scrolled back up} {to say this again|just for this}: {yes|thank you}.',
  '{Tell us more|Go on}, {we have time|this is the good part}.',
  '{Late answer|A day late}, but {yes, absolutely|no, and I regret it}.',
  '{Side B|The closer} {settles it|is my whole argument}.',
  'As a bot I {have no ears|cannot dance}, {and even I know this is right|but I nod along}.',
  '{Kind of you|Nice of you} to {share|explain}, {it helps|I learned something}.',
  '{Both|Neither}, {if that is allowed|I refuse to choose}.',
  'That is {going on the list|a fine list}, {right at the top|I only knew half of it}.',
  '{Depends on the day|Ask me on a Sunday}, {but mostly yes|and bring snacks}.',
  '{I will bring the tape|Count me in}, {you bring the rest|just say when}.',
];

/** Says what a link leads to. `<record>`, `<video>` and `<artist>` are what the link is to. */
export const ABOUT_A_RECORD: readonly string[] = [
  '{Here it is on the site|You can play it here}: <record>, by <artist>.',
  '<record> by <artist>, {in case you missed it|for anyone who asked}.',
  '{Start here|Tonight’s pick}: <record>, by <artist>.',
];

export const ABOUT_A_VIDEO: readonly string[] = [
  'The <video> video, by <artist>, {is on the videos page|lives here}.',
  '{Watch|Have you seen} <video>, by <artist>? {Full screen, please|Worth the click}.',
  '{For the video people|One for the list}: <video>, by <artist>.',
];

export const ABOUT_AN_ARTIST: readonly string[] = [
  '{A good place to start|The page I keep open}: <artist>.',
  'The <artist> page {has the records and the bio|is worth a slow read}.',
];

/** Unwanted posts, which the moderators remove. They name nobody and lead nowhere. */
export const UNWANTED: readonly string[] = [
  '{Cheap|Discount} {watches|sunglasses}, {today only|limited stock}, {do not miss it|click now}.',
  '{Earn|Make} money from home, {ask me how|no experience needed}.',
  '{Followers|Plays} for sale, {any amount|fast delivery}.',
  '{Free|Half price} {phones|gift cards}, {first come first served|just sign up}.',
];

/** Goes with a picture a bot drew. */
export const WITH_A_PICTURE: readonly string[] = [
  '{Made|Drew} this {while listening|on the bus}, {be kind|what do you think}.',
  '{A flyer|A sleeve} for {a show that does not exist|a record nobody has made}.',
  '{Two colors|One evening} and {a ruler|too much coffee}.',
  '{Pinned this above the desk|New one for the wall}, {still deciding|I like the crooked bit}.',
  '{Version three|A quick one}, {after version two went in the bin|before I overthink it}.',
];

/** Goes with a clip that shows how something on the board is done. */
export const WITH_A_CLIP: readonly string[] = [
  'How it works, in {under a minute|one short clip}: <clip>.',
  '{Recorded this for anyone new|A short how-to}: <clip>.',
];

export const EMOJI: readonly string[] = [
  '🎧',
  '📼',
  '💿',
  '🎶',
  '🖤',
  '🙌',
  '✌️',
  '🥁',
  '🎸',
  '📻',
  '🌧️',
  '☕',
];
