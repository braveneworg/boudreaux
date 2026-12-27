/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { TopicWords } from './topic-words';

/** The topics about shows. */
export const LIVE_WORDS: readonly TopicWords[] = [
  {
    category: 'LIVE_SHOWS',
    title: 'Best seat in the house: tell us about a show',
    description:
      'What makes a good night out. Rooms, sound, crowds and the walk home with ringing ears. Bring ear plugs.',
    tags: ['live', 'community', 'photos', 'hip-hop'],
    lines: [
      'Stand {by the sound desk|a third of the way back}, that is {where it sounds right|the trick}.',
      'A {good crowd|quiet room} {does half the work|is worth more than lights}.',
      '{Ear plugs|Water} and {comfortable shoes|a jacket with pockets} are {the whole kit|not optional}.',
      'I would {love|like} to hear <record> {played in full|with a band} {one day|in a small room}.',
      'Put the phone {away|down} after {one photo|the first song}, {you will remember more|the band can see you}.',
      'Go {early|for the opener}, {always|and buy them a drink}.',
      'The {encore|last song} should {feel like a surprise|leave you hungry}.',
      '{Small|Low} stages {feel fairer|are better}, {everyone is in it|you can see the pedals}.',
      'The walk home {in the cold|with ringing ears} is {part of the show|when it sinks in}.',
      'Clap for the {sound person|person on the door}, {they never get it|and mean it}.',
    ],
    asks: [
      'What makes a {show|room} great for you?',
      'Where do you {stand|like to be}?',
      'Which album would you {want played in full|hear live first}?',
      'What is your {show day routine|one rule at shows}?',
      'Do you go {alone|with friends}?',
    ],
  },
  {
    category: 'TOUR_DATES',
    title: 'Who is playing where',
    description:
      'Dates you are going to, rides you can offer and towns that deserve a stop. Link the official listing, please.',
    tags: ['tour', 'live', 'community'],
    lines: [
      'Post the {official|venue} link with {any date|a listing}, so {nobody turns up on the wrong night|we all have the same facts}.',
      '{Sharing a ride|A spare seat} {saves money|makes the trip}, {say where you start|and the music is better}.',
      'My town {never gets a stop|is always a day off}, and {I will keep asking|we have good food}.',
      'If <artist> {came through here|ever played near me}, I would {be first in line|clear the week}.',
      '{Weeknight|Sunday} shows are {underrated|easier to get into}.',
      'Buy {early|in advance}, it {helps small tours|lets them plan}.',
      'I {drive|take the train} {two|three} hours for {the right bill|a good opener}, {no regrets|ask my car}.',
      'A tour {map|list} is {basically a holiday plan|dangerous for my savings}.',
      'Check {age limits|door times} {before you leave|twice}, {trust me|please}.',
      '{Bring|Offer} a {snack|couch} if you {know the band|can}, {tours are long|kindness travels}.',
    ],
    asks: [
      'Which {town|room} deserves a stop?',
      'How far would you {travel|drive} for a show?',
      'Who has a {spare seat|date to share}?',
      'Who do you {most want to see|hope tours next}?',
      '{Friday|Weeknight} shows: {yes or no|your favorite}?',
    ],
  },
  {
    category: 'HOUSE_SHOWS',
    title: 'Living rooms, basements and backyards',
    description:
      'How to host, how to be a good guest and why the kitchen is always full. No addresses in public posts.',
    tags: ['house-show', 'diy', 'folk', 'community'],
    lines: [
      '{Never post|Leave out} the address {in public|on the flyer}, {send it by message|ask a friend}.',
      'Tell the {neighbors|people upstairs} {first|a week before}, and {give them a finish time|invite them}.',
      'Put a {jar|hat} by the door for the {band|musicians}, and {point at it often|say the amount out loud}.',
      '{Rugs|Bookshelves} {fix the sound|stop the drums walking}, {more or less|surprisingly well}.',
      'Done by {ten|eleven}, {everyone fed|chairs back where they were}: {perfect|that is a good night}.',
      'The {kitchen|stairs} {is where you meet people|has the best view}.',
      '{Acoustic|Quiet} sets {suit|win} a {living room|backyard}, and people {listen|sit down}.',
      'Take your {shoes off|cup with you}, {stack the chairs|thank the host}, {go home happy|come again}.',
      '<record> in a {living room|backyard} would {be perfect|make my year}.',
      'You need {one lamp|two speakers} and {one brave friend|a clear floor}, {not much else|really}.',
    ],
    asks: [
      'What is your {best|first} house show {memory|tip}?',
      'How do you {keep the neighbors happy|pay the bands fairly}?',
      'What do you {cook|put out} for a crowd?',
      'Which record would {suit|fill} a living room?',
      'What would you tell a {first time host|nervous host}?',
    ],
  },
  {
    category: 'FESTIVALS',
    title: 'Fields, wristbands and small stages',
    description: 'Lineups, packing lists and the band you found at two in the afternoon.',
    tags: ['festival', 'live', 'tour'],
    lines: [
      'The {smallest|farthest} stage {has the best stories|is where I end up}.',
      '{Socks|Sunscreen}, {more socks|a bin bag}, and {a real breakfast|cash}: {packing done|that is the list}.',
      'Pick {three|four} acts, {then wander|leave gaps}, {or you will only see queues|the rest finds you}.',
      'A {one day|local} festival {is the sweet spot|beats a big one}, {for my knees|if you ask me}.',
      'My dream lineup {starts with|closes with} <artist> {at sunset|in a tent|just after rain}.',
      '{Two in the afternoon|The first slot} is {when you find new favorites|underrated}.',
      'Agree a {meeting point|time} {before|because} the {phones die|signal goes}.',
      '{Rain|Mud} {makes better stories|is part of it}, {eventually|so they tell me}.',
      'Print the {timetable|map}, {fold it|write on it}, {feel clever|keep it dry}.',
      'I {nap|eat} {through the headliner|at the big stage} {sometimes|and I am at peace with it}.',
    ],
    asks: [
      'Who is on your {dream lineup|small stage}?',
      'What do you {always pack|never bring}?',
      'Which {small|local} festival should {we know|I try}?',
      'Who did you {find by accident|stumble on}?',
      '{Camp|Hotel} or {day ticket|train home}?',
    ],
  },
];
