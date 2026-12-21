/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { NewRow } from '../database/open-database';

/** An artist of the development database, and the links stored for them. */
interface SeededArtist {
  artist: NewRow<'artist'>;
  urls: Array<Pick<NewRow<'url'>, 'platform' | 'url'>>;
}

export const DEFAULT_ARTISTS_WITH_URLS: SeededArtist[] = [
  {
    artist: {
      akaNames: 'Ceschi',
      firstName: 'Julio',
      middleName: 'Francisco',
      surname: 'Ramos',
      slug: 'julio-francisco-ramos-aka-ceschi',
      displayName: 'Ceschi',
      email: 'update-this-email-address@example.com',
      // TODO: strip telephone formatting leaving +country code and phone number numbers only
      phone: '+1234567890',
      bio: `
        Ceschi Ramos (the name is pronounced like "chess-key") crafts a
        distinctive blend of progressive hip-hop infused with folk and
        indie rock influences. While he possesses nearly mathematical
        precision in his technical rapping abilities, his core identity
        is that of a singer-songwriter. His catalog reflects this duality—one
        track might feature rapid-fire, punk-driven verses delivered at
        blistering speed, while the next could be a stripped-down folk ballad
        accompanied only by acoustic guitar.
      `,
      publishedOn: new Date(),
    },
    urls: [
      { platform: 'PATREON', url: 'https://www.patreon.com/ceschi' },
      { platform: 'BANDCAMP', url: 'https://ceschi.bandcamp.com' },
      { platform: 'WEBSITE', url: 'https://ceschiramos.com' },
      { platform: 'WEBSITE', url: 'https://linktr.ee/ceschi' },
    ],
  },
  {
    artist: {
      firstName: 'Myles',
      middleName: '',
      surname: 'Bullen',
      akaNames: 'beatboxpoet',
      slug: 'myles-bullen',
      email: 'update-this-email-address@example.com',
      phone: '+1234567890',
      bio: `
        Myles Bullen (they/he) is an Indigenous genre-fluid artist,
        ukulele-playing rapper, and spoken-word poet based in Portland, Maine.
        Often described as a "soft rap art poet," Bullen creates music that
        defies easy categorization, weaving together elements of hip-hop,
        folk punk, indie rock, spoken word, and emo rap into something wholly
        their own.
      `,
      publishedOn: new Date(),
    },
    urls: [
      { platform: 'BANDCAMP', url: 'https://mylesbullen.bandcamp.com/community' },
      { platform: 'WEBSITE', url: 'https://mylesbullen.com' },
      { platform: 'INSTAGRAM', url: 'https://instagram.com/beatboxpoet' },
    ],
  },
  {
    artist: {
      firstName: 'Gregory',
      middleName: '',
      surname: 'Pepper',
      slug: 'gregory-pepper',
      email: 'update-this-email-address@example.com',
      phone: '+1234567890',
      bio: `
        Greggory Pepper is a Canadian singer, songwriter, and music producer
        known for his eclectic blend of indie pop, folk, and electronic music.
        Based in Toronto, Pepper has released several albums and EPs that showcase
        his knack for crafting catchy melodies and introspective lyrics. His music often features
        lush arrangements and a mix of acoustic and electronic instrumentation,
        creating a sound that is both modern and timeless. Pepper has collaborated
        with various artists and producers, further expanding his musical horizons
        and experimenting with different styles and genres. With a dedicated fanbase
        and critical acclaim, Greggory Pepper continues to make a significant impact.
      `,
      publishedOn: new Date(),
    },
    urls: [
      { platform: 'BANDCAMP', url: 'https://gregorypepper.bandcamp.com/' },
      { platform: 'WEBSITE', url: 'https://www.camppepper.com/' },
      { platform: 'INSTAGRAM', url: 'https://www.instagram.com/gregorypepper/?hl=en' },
    ],
  },
  {
    artist: {
      firstName: 'David',
      middleName: '',
      surname: 'Ramos',
      slug: 'david-ramos',
      email: 'update-this-email-address@example.com',
      phone: '+1234567890',
      bio: `
        David Ramos is an American multi-instrumentalist, producer, and
        co-founder of Fake Four Inc., the independent record label he
        established alongside his brother Ceschi in 2008 in New Haven,
        Connecticut. A remarkably versatile musician, David was recognized by
        Modern Drummer magazine as one of the top 10 progressive drummers
        (ranked just after Thomas Pridgen) while still a student at
        Wesleyan University.
      `,
      publishedOn: new Date(),
    },
    urls: [{ platform: 'BANDCAMP', url: 'https://davidramos.bandcamp.com/' }],
  },
  {
    artist: {
      firstName: 'Factor',
      middleName: '',
      surname: 'Chandelier',
      slug: 'factor-chandelier',
      email: 'update-this-email-address@example.com',
      phone: '+1234567890',
      bio: `
        20 years after the release of his first album, Factor Chandelier
        has created Time Invested II, a nostalgic and energetic compilation
        reminiscent of how his music career started. With the intent of
        creating something inspiring for a younger self, the producer
        collaborated with his heroes, long-time friends and contemporaries
        to create a work of 16 songs. Time Invested II features a mix of
        artists that include tour mates, frequent collaborators and friends
        with whom Factor Chandelier shares undeniable creative bonds.
        The release of the album aligns with his 40th birthday and somehow
        still feels like this might just be the beginning.
      `,
      publishedOn: new Date(),
    },
    urls: [
      { platform: 'WEBSITE', url: 'https://factorchandelier.com/' },
      { platform: 'BANDCAMP', url: 'https://factorchandelier.bandcamp.com/' },
      { platform: 'INSTAGRAM', url: 'https://www.instagram.com/factorchandelier/?hl=en' },
      {
        platform: 'PATREON',
        url: 'https://www.patreon.com/factorchandelier?utm_source=ig&utm_medium=social&utm_content=link_in_bio&fbclid=PAZXh0bgNhZW0CMTEAc3J0YwZhcHBfaWQMMjU2MjgxMDQwNTU4AAGnPQelGoEVGUDmGYNrjq7YjywmNSjdAlF89CxrBPLylVohYkxm8eFyhWNQPrM_aem_MhJV08208R2ZaV8B328M1w',
      },
      {
        platform: 'SPOTIFY',
        url: 'https://open.spotify.com/artist/68XL9b5CHwRP50KMcVGl33',
      },
    ],
  },
  {
    artist: {
      firstName: 'Nathan',
      surname: 'Conrad',
      akaNames: 'Spoken Nerd',
      slug: 'spoken-nerd',
      email: 'update-this-email-address@example.com',
      phone: '+1234567890',
      bio: `
        Spoken Nerd has built a reputation for crafting cleverly layered lyrics that strike the perfect balance of wit
        and self-awareness. Now, with his debut release on Fake Four Records, he's generating significant buzz in the
        underground hip-hop community. Creative imagery and explorations of the human condition have long been hallmarks
        of Spoken Nerd's work, but this latest studio effort breaks new ground with jazz-infused instrumentation and
        notable guest appearances from Blueprint and Manchild. Producer Ryan Griffin shaped the sonic landscape for the
        album, translating Nerd's conceptual vision into a sound that should resonate with longtime supporters and
        newcomers alike. At the heart of the project is frontman Nathan Conrad—the kind of artist who feels like a
        trusted companion—and as he hits the road for his Fall tour, he's eager to connect with audiences
        ready to join him on the journey.
      `,
      publishedOn: new Date(),
    },
    urls: [
      {
        platform: 'BANDCAMP',
        url: 'https://fakefour.bandcamp.com/album/i-need-a-friend-like-you',
      },
    ],
  },
  {
    artist: {
      firstName: 'Scotty',
      surname: 'Trimble',
      akaNames: 'Sixo',
      slug: 'sixo',
      email: 'update-this-email-address@example.com',
      phone: '+1234567890',
      bio: `
        Scotty Trimble, who traded a career as a professional motocross racer
        for life as an indie rap producer under the name Sixo, has long
        grappled with philosophical questions about human agency.
        He's drawn to the idea that every event carries a certain probability
        of occurring, which raises uncomfortable questions: If we're operating
        within a finite set of variables, can we truly claim ownership over our
        decisions? Is the sense that we're directing our own lives nothing more
        than an elaborate illusion? These existential preoccupations, combined
        with a deep love of psychedelic rock from the 1960s and '70s, drove
        Sixo into his home studio to create The Odds of Free Will, his third
        and final full-length album. R.I.P Sixo.
      `,
      publishedOn: new Date(),
    },
    urls: [
      {
        platform: 'BANDCAMP',
        url: 'https://fakefour.bandcamp.com/album/the-odds-of-free-will',
      },
    ],
  },
  {
    artist: {
      firstName: 'Onry',
      surname: 'Ozzborn',
      slug: 'onry-ozzborn',
      email: 'update-this-email-address@example.com',
      phone: '+1234567890',
      bio: `
        Onry Ozzborn, born Onry Lorenz Ozzborn, is an American rapper and producer
          from Seattle, Washington. He is a founding member of the hip-hop group
          Dark Time Sunshine alongside Zavala, and has been associated with the
          underground hip-hop collective Oldominion. Known for his introspective
          and often dark lyrical content, Ozzborn has released numerous solo albums
          and collaborative projects throughout his career, establishing himself
          as a significant figure in the Pacific Northwest underground hip-hop scene.
      `,
      publishedOn: new Date(),
    },
    urls: [{ platform: 'WEBSITE', url: 'https://en.wikipedia.org/wiki/Onry_Ozzborn' }],
  },
];
