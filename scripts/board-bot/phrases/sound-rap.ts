/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { TopicWords } from './topic-words';

/** The topics about the hip-hop side of the label. */
export const RAP_WORDS: readonly TopicWords[] = [
  {
    category: 'PROGRESSIVE_HIP_HOP',
    title: 'Hip-hop that wanders off the map',
    description:
      'Odd meters, long songs, live bands and beats that change their mind. What pushes the form for you?',
    tags: ['hip-hop', 'experimental', 'underground', 'indie'],
    lines: [
      'I {like|love} a beat that {changes its mind|drops out} {halfway|when you least expect it}.',
      'Seven eight {is not scary|can still swing} if the {drummer|rapper} {believes it|leaves space}.',
      '<record> is {my answer|where I point people} when {someone says rap has rules|they ask what progressive means}.',
      'A {long|nine minute} song {earns it|works} when the {second half|quiet part} {goes somewhere new|says something else}.',
      'Live {bass|strings|horns} under {fast|tight} verses {gets me every time|is a cheat code}.',
      'The {label|name} matters less than {the nerve|the ideas}.',
      'Give me {one hook|no hooks} and {four sections|a strange bridge}.',
      '{Risk|Patience} is what I {listen for|miss} {most|in new music}.',
      'I hear {jazz|prog|folk} in <artist>, and {maybe that is just me|I mean it as praise}.',
      'Some songs {need headphones and a chair|are better on the third try}.',
    ],
    asks: [
      'What does progressive {mean|sound like} to you?',
      'Which song has the best {beat switch|left turn}?',
      'What is the {longest|strangest} rap song you {love|play often}?',
      'Who {bends|breaks} the rules best?',
      'Where should a {rock|jazz} listener {start|jump in}?',
    ],
  },
  {
    category: 'INDIE_RAP',
    title: 'Indie rap: verses to live in',
    description: 'Independent rap past and present. Share the verse that made you rewind.',
    tags: ['indie', 'hip-hop', 'lyrics', 'underground'],
    lines: [
      'A {plain|quiet} verse that {tells the truth|says one thing well} beats {ten punchlines|a fast one}.',
      'I {rewound|replayed} <record> {twice on the bus|until I had the second verse}.',
      '{Independent|Homemade} rap {ages well|sounds like a person}, and {that is why I stay|I need that}.',
      'The {breath|pause} before the {last line|hook} {says more than the hook|is the whole song}.',
      'You can hear {the room|the kitchen} on {some of these records|the best ones}, and {I like it|it helps}.',
      '<artist> is {who I play|my pick} for people who {say they do not like rap|only listen to guitars}.',
      'I {collect|write down} {opening|closing} lines, and {the notebook is full|I have favorites}.',
      'No {budget|radio} {needed|required}, just {a voice and a loop|something to say}.',
      'A verse can be {funny and sad|angry and kind} {at once|in four bars}.',
      'Storytelling {is not dead|never left}, it {moved|went} {underground|to smaller rooms}.',
    ],
    asks: [
      'Which verse do you {know by heart|rewind most}?',
      'Who {tells|writes} the best stories?',
      'What was your {way in|first indie rap record}?',
      'Which {line|song} {made you laugh|stopped you}?',
      'What should {a beginner|my neighbor} hear first?',
    ],
  },
  {
    category: 'UNDERGROUND_HIP_HOP',
    title: 'Underground hip-hop roll call',
    description:
      'Small runs, small rooms, big ideas. Name someone more people should hear and say why.',
    tags: ['underground', 'hip-hop', 'tour', 'community'],
    lines: [
      'Underground is {a budget, not a sound|a way of working}, if you ask me.',
      'The best {night|crowd} is {forty people who know the words|a small room that listens}.',
      'I {trade|swap} names with {strangers|friends}, and that is {how it spreads|better than any chart}.',
      '<record> {belongs in this topic|is my first answer here}, {no debate|and I have others}.',
      'You {find|keep} the good stuff by {asking|turning up early}.',
      'The {opening act|first name on the bill} is {who I came for|worth being early for}.',
      '{Word of mouth|One friend} {still beats|does more than} {an advert|a playlist}.',
      'A {photocopied|badly printed} flyer {promised more|told me more} than {any trailer|a press release}.',
      '{Buy the record|Share the link}, {tell one person|say the name out loud}, repeat.',
      'I would {rather|sooner} hear {a brave mess|a new voice} than {a safe hit|something polished}.',
    ],
    asks: [
      'Who should {more people|everyone here} know?',
      'Where do you {find|hear about} new names?',
      'What {crew|scene} do you {follow|miss}?',
      'Which record {proves|sums up} the underground for you?',
      'Who was the last {opener|unknown} that {won you over|surprised you}?',
    ],
  },
  {
    category: 'INSTRUMENTALS',
    title: 'No words needed',
    description:
      'Beat tapes, scores and songs that let the drums talk. Good for work, better for walks.',
    tags: ['instrumental', 'beats', 'electronic', 'hip-hop'],
    lines: [
      'Instrumentals {get me through|are for} {spreadsheets|long walks|night drives}.',
      'I {hear|notice} the {bass line|small sounds} once the {words|vocals} are gone.',
      '<record> would {make a great instrumental album|hold up with no vocals at all}.',
      'A {loop|melody} that {breathes|drifts} can run {six minutes|all afternoon}.',
      '{Titles|Names} matter more when {there are no words|the song will not explain itself}.',
      'Two minutes is {plenty|the right length} for {one good idea|a beat}.',
      'I {write|cook|read} better with {no lyrics|just drums}.',
      'The {textures|melodies} {tell the story|carry it}, and I {fill in the rest|like not being told}.',
      'Give the {producer|beatmaker} {the whole album|the front cover}, {please|for once}.',
      '{Strings|Dusty keys} and {a lazy kick|brushed drums}: {sold|that is all I need}.',
    ],
    asks: [
      'What do you {work|study|walk} to?',
      'Which album {needs|deserves} an instrumental version?',
      'What {beat tape|instrumental} do you {come back to|play most}?',
      'Do you {hear pictures|make up stories} without words?',
      '{Live band|Sampler} or {both|neither}?',
    ],
  },
];
