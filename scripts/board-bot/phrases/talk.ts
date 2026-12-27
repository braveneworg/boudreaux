/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { TopicWords } from './topic-words';

/** The topics about what is said of music. */
export const TALK_WORDS: readonly TopicWords[] = [
  {
    category: 'REVIEWS',
    title: 'Short reviews, no scores',
    description:
      'A few honest sentences about a record. Who would like it, and what should they play first?',
    tags: ['reviews', 'new-music', 'vinyl', 'digital'],
    lines: [
      '<record>, {in one line|short version}: {bring headphones|play it at night|give it two evenings}.',
      '<record> is for people who {like words|want drums with ideas|read liner notes}, {I think|if you ask me}.',
      'Scores {tell me nothing|start fights}, {a favorite minute|one good sentence} {tells me everything|does the job}.',
      'Say what it {does|sounds like} before {what it is worth|if it is good}.',
      'I {changed my mind|came around} on {a record|an album} {this month|after a year}, and {that is allowed|it felt great}.',
      'A {kind|careful} review can {still say no|be critical}.',
      '{Start with|Play} the {third|last} song, {then go back|and see if you agree}.',
      'It {grew|settled} on me {slowly|by the weekend}, {like the good ones do|so give it time}.',
      'The {middle|second side} of <record> is {where I live|my favorite stretch}.',
      'I write reviews {to remember|for one friend}, and {it shows|that keeps them short}.',
    ],
    asks: [
      'What are you {reviewing|playing} this week?',
      'Which record did you {change your mind about|get wrong}?',
      'Do reviews {change what you buy|help you}?',
      'Which {track|minute} would you {play someone first|choose}?',
      'Can you do it in {one sentence|ten words}?',
    ],
  },
  {
    category: 'INTERVIEWS',
    title: 'Questions you would ask',
    description:
      'Great interviews and the questions nobody asks. Link the ones you loved. No made up answers, please.',
    tags: ['interviews', 'community', 'liner-notes', 'zines'],
    lines: [
      'I would ask <artist> {what they threw away|what is on their shelf|about the first thing they ever recorded}.',
      '{Ask about|Start with} {the boring parts|a specific song}, {that is where the stories are|people relax}.',
      'The best {interviews|talks} {wander|have long silences}, and {somebody left them in|I am grateful}.',
      'A {good question|careful listener} {beats|matters more than} {a famous guest|a clever intro}.',
      'Please {quote|link} the {source|whole thing}, {half a quote is a rumor|context matters}.',
      'I {read|listen to} {old|long} interviews {on trains|before a new record}, and {hear the songs differently|always learn a name}.',
      'Skip {influences|the awards}, ask {what went wrong|who carried the amps}.',
      'If I had one question about <record>, it would be {how it started|which song came last|what got cut}.',
      '{Print|Radio} interviews {age well|deserve an archive}, {somebody save them|really}.',
      'Let {the drummer|the engineer} talk {too|for once}.',
    ],
    asks: [
      'Who would you {interview|sit next to on a long flight}?',
      'What question {never gets asked|would you open with}?',
      'Which interview {changed how you hear|sent you back to} a record?',
      '{Read|Listen}: which do you prefer?',
      'What is the best {answer|question} you {ever heard|remember}?',
    ],
  },
  {
    category: 'RADIO_AND_CHARTS',
    title: 'College radio and the small charts',
    description: 'Stations, shows and playlists made by people. Tell us when you are on air.',
    tags: ['radio', 'new-music', 'underground', 'community'],
    lines: [
      'College radio {still matters|raised me}, and {the two in the morning slot is the best|you can stream most of it}.',
      'A {person|student} {picking records|with a stack of CDs} {beats|knows more than} {an algorithm|any playlist}.',
      'I would {open|close} a show with <record>, {no introduction|then talk over nothing}.',
      '{Dead air|A wrong button} is {charming|how you know it is live}.',
      '{Request|Call in} something, {they love it|someone is sitting there alone}.',
      'Small charts {tell you what people played|are a map}, {not what was paid for|so read them}.',
      'I {write down|look up} {names|songs} from {the car radio|a late show}, {always at a red light|and lose the paper}.',
      'A {theme|two hour} show {about rain|with one rule} {is my favorite kind|always wins}.',
      'Post your {playlist|set list} {after the show|with times}, {please|so we can catch up}.',
      '{Community|Local} stations {need volunteers|run on goodwill}, {ask yours|it is fun}.',
    ],
    asks: [
      'Which {station|show} should we {stream|know}?',
      'Who here {has a show|has been on air}?',
      'What was the last song you {heard first on|looked up from} the radio?',
      'What would you {open|end} a show with?',
      'Do you {still|ever} call in requests?',
    ],
  },
];
