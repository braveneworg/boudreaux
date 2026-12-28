/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { TopicWords } from './topic-words';

/** The topics about what music looks like. */
export const VIDEO_AND_ART_WORDS: readonly TopicWords[] = [
  {
    category: 'MUSIC_VIDEOS',
    title: 'Music videos, frame by frame',
    description:
      'The label’s videos and others you love. Pick a moment, tell us the time, and say why it works.',
    tags: ['video', 'artwork', 'new-music', 'label'],
    lines: [
      'The {edit|cut} in the <video> video {lands right on the snare|has a rhythm of its own}, {to my eye|I think}.',
      '{Pause|Slow down} the <video> video {anywhere|at the halfway mark} and {look at the background|enjoy the framing}.',
      'I {watched|played} the <video> video {with the sound off|twice}, and {it still works|noticed new things}.',
      'A {small|tiny} budget and {one good idea|a strange hat} {beats|outlasts} {a crane shot|expensive smoke}.',
      '{Lyric|Animated} videos {are an art|deserve more credit}, {done well|especially the hand made ones}.',
      'The videos page is {a good way to lose an evening|worth scrolling to the bottom}.',
      'One {location|long take} {done well|and some nerve} {is plenty|holds me}.',
      'The <video> video {goes on|is on} my list of {favorites|ones to show friends}.',
      '{Color|Light} does {the storytelling|more than plot} in {most of my favorites|a three minute film}.',
      'I like when the {song|singer} {is not in the first shot|takes a while to show up}.',
    ],
    asks: [
      'Which video should {I watch|we talk about} next?',
      'What {shot|moment} do you {remember|rewind}?',
      '{Story|Performance} or {animation|one long take}?',
      'Which song {needs|deserves} a video?',
      'What is the best {low budget|homemade} video you know?',
    ],
  },
  {
    category: 'LIVE_VIDEOS',
    title: 'Live on tape: sessions and full sets',
    description:
      'Filmed sets, radio sessions and shaky phone clips with great sound. Links welcome.',
    tags: ['video', 'live', 'recording', 'radio'],
    lines: [
      'A {session|set} filmed {in one take|with two cameras} {shows you who can play|is plenty}.',
      '{Sound|Audio} from the {desk|room} matters {more than the picture|most}.',
      'I {watch|keep} {full sets|radio sessions} {while I cook|for bad days}.',
      'You {learn|see} {how a song is built|who is really listening} when the {camera|shot} {stays on the hands|does not cut}.',
      'I would {watch|love} a {session|full set} of <record> {on repeat|in a quiet studio}.',
      'The {mistake|laugh} at the {start|end} is {why I like live tape|the best second}.',
      'Shaky {phone|front row} clips {have charm|count}, {for a minute or two|if the sound holds}.',
      'Somebody {should archive|is archiving} {these|local sets}, {bless them|before the links die}.',
      '{Small|Odd} rooms {film well|look better than arenas}.',
      'Add the {date and room|names of the players} when you {upload|post}, {future fans need it|please}.',
    ],
    asks: [
      'Which {session|set} do you {go back to|recommend}?',
      '{Full set|One song}: what do you {watch|prefer}?',
      'Who {sounds better|should be filmed} live?',
      'What makes a {session|live clip} work?',
      'What did you {film|save} that still holds up?',
    ],
  },
  {
    category: 'ALBUM_ART',
    title: 'Judge it by the cover',
    description:
      'Covers you would hang on a wall. Say what the art tells you before the music starts.',
    tags: ['artwork', 'vinyl', 'collecting', 'reviews'],
    lines: [
      'The cover of <record> {looks good across a room|works at any size}, {to my eye|and that is rare}.',
      'A cover should {make you ask a question|sound like the record}, {not explain it|somehow}.',
      '{Hand lettering|One odd photo} {beats|ages better than} {a fancy font|a glossy render}.',
      'I {bought|picked up} {three|too many} records {for the art alone|this year because of the front}, and {two were great|no regrets}.',
      '{Look at|Do not skip} the {back cover|spine}, {someone sweated over it|the jokes are there}.',
      '{Twelve inches|A gatefold} gives {an artist|a painting} room to {breathe|show off}.',
      'Small {thumbnails|squares} {are cruel to detail|taught designers to be brave}.',
      'The best ones {look strange at first|get better with the music on}.',
      'I would {hang|frame} <record> {in the kitchen|next to the window}.',
      'Credit the {painter|photographer|designer} {when you post|by name}, {always|please}.',
    ],
    asks: [
      'Which cover would you {hang up|wear}?',
      'What did you buy {for the art alone|because of the back cover}?',
      '{Photo|Painting} or {type only|collage}?',
      'Which cover {fooled you|promised something else}?',
      'What does a good cover {do|need}?',
    ],
  },
  {
    category: 'POSTERS_AND_FLYERS',
    title: 'Paper on lampposts',
    description:
      'Gig posters and photocopied flyers. Share a scan, a printing tip or a story about tape.',
    tags: ['flyers', 'artwork', 'live', 'diy'],
    lines: [
      '{Two colors|Black on yellow} and {big type|one drawing}: {done|you can read it from a bus}.',
      '{Date, place, names|Who, when, where}, {in that order|and leave the poem off}, {please|I beg you}.',
      'A {photocopier|cheap printer} has {a look of its own|better taste than most apps}.',
      'I {keep|save} flyers in a {folder|shoebox}, and {the tape marks are part of it|it is my favorite archive}.',
      'Wheat paste {lasts|is forever}, {ask before you use it|tape is polite}.',
      '{Screen prints|Hand cut letters} {smell like a show|are worth the mess}.',
      'Put the {small print|age limit} {on it|where people can read it}, {it saves arguments|trust me}.',
      'I would {draw|print} a poster for <artist> {just for fun|in two colors}.',
      'Leave {white space|a margin}, {it is free|your eyes will thank you}.',
      'Old flyers are {the best history|how I learn band names}, {really|every time}.',
    ],
    asks: [
      'What is the {oldest|best} flyer you {kept|have}?',
      'How do you {print|make} yours?',
      '{Screen print|Photocopy}: which {look|smell} do you prefer?',
      'What should {every|a good} flyer {have|say}?',
      'Which poster {is on your wall|do you regret not taking}?',
    ],
  },
  {
    category: 'PHOTOGRAPHY',
    title: 'Three songs, no flash',
    description:
      'Shooting shows and portraits, on film or a phone. Share a picture and how you took it.',
    tags: ['photos', 'live', 'artwork', 'gear'],
    lines: [
      '{Three songs|One lens}, no flash, {and stay low|then put it away and watch}.',
      'Wait for {the breath|the drummer to look up}, not {the jump|the big pose}.',
      '{Grain|Blur} is {fine|honest}, {missed focus is not|most of the time}.',
      'Shoot the {hands|crowd|setlist} {too|before the singer}, {nobody else will|that is the story}.',
      'Ask {before|first} you {post faces|get close}, {every time|it costs nothing}.',
      '{Red light|Smoke} {ruins|eats} {skin tones|everything}, so {go black and white|make friends with it}.',
      'Film {slows me down|costs money}, and {that helps|I choose better}.',
      'The {load in|empty room} {is the picture I keep|looks better than the show}.',
      'Give the {band|venue} {a copy|the files}, {credit goes both ways|they remember}.',
      'I {edit|pick} {the next day|ten, then three}, {with fresh eyes|never at midnight}.',
    ],
    asks: [
      'What do you {shoot on|carry to a show}?',
      'How do you handle {red light|the dark}?',
      'Which {photo|music photographer} do you {go back to|admire}?',
      '{Film|Phone}: what gives you the {best|luckiest} shots?',
      'What is the {one picture|moment} you {missed|got}?',
    ],
  },
  {
    category: 'ZINES_AND_PRINT',
    title: 'Fold, staple, trade',
    description:
      'Zines, lyric books and small print runs. Trade a page, share a layout, ask for staples.',
    tags: ['zines', 'diy', 'artwork', 'interviews'],
    lines: [
      'One sheet, {eight pages|three folds}, {no staples|and a pen}: {you have a zine|start there}.',
      '{Cut and paste|Glue and scissors} {beats|is faster than} {any template|learning software}, {still|for me}.',
      'Print {twenty|thirty}, {trade ten|leave five in a cafe}, {keep one|mail the rest}.',
      'I would {read|staple} a zine about {the art of|every lyric on} <record> {tomorrow|twice}.',
      '{Smudges|Crooked pages} {prove a person did it|are welcome}.',
      'Interview {the merch seller|a sound engineer}, {they know everything|it is a better read}.',
      'A {long arm|borrowed} stapler {changes your life|is a community asset}.',
      'The {letters page|contact page} is {my favorite part|where friends come from}.',
      'Put the {date|issue number} on it, {future you will care|libraries love that}.',
      'Paper {waits|does not ping you}, and {I need that|that is why it lasts}.',
    ],
    asks: [
      'What is {in|on the cover of} your next issue?',
      'Who wants to {trade|swap}?',
      'What {paper|stapler} do you {use|swear by}?',
      'Which zine {got you started|do you keep by the bed}?',
      'What would you {interview someone about|print first}?',
    ],
  },
];
