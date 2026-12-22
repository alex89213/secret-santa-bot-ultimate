# Design

The site has one look: a dark evergreen palette with red for Christmas, a little gold, and snow. It's festive in a few deliberate places and quiet everywhere else.

## Color

All colors are CSS custom properties in `src/app/globals.css`. Components use the tokens, never raw values.

| Token                      | Value                         | Used for                                               |
| -------------------------- | ----------------------------- | ------------------------------------------------------ |
| `--bg`                     | `#0f1f1a`                     | Page background                                        |
| `--surface` / `--raised`   | `#172a22` / `#1f3529`         | Cards, top bar, menus                                  |
| `--field`                  | `#1c3229`                     | Inputs and secondary buttons                           |
| `--line` / `--line-strong` | `#2c4538` / `#3d5c4b`         | Borders and dividers                                   |
| `--text` / `--muted`       | `#f3ead8` / `#a3b5aa`         | Body text and secondary text                           |
| `--red`                    | `#ea5e52`                     | Page titles, the recipient's name, links, list numbers |
| `--primary`                | `#c8433a`                     | Primary buttons and the active tab                     |
| `--gold`                   | `#d9ad55`                     | The tree star, ornament cap and pending states         |
| `--good`                   | `#8fcf9f`                     | Completed and matched states                           |
| `--pine` / `--berry`       | `#4f9c66` / `#d6473e`         | Artwork                                                |
| `--snow` / `--snow-edge`   | `#e9f0ea` / translucent black | Falling snow                                           |

## Type

- **Literata** for headings, the brand and the recipient's name.
- **Geist** for everything else.

Both are under the SIL Open Font License and are self-hosted with `next/font`, so no request goes to a font CDN.

## Artwork

Original flat illustrations in `src/components/decor.tsx`: tree (the logo, and the favicon in `src/app/icon.svg`), Santa hat, holly, ornament and candy cane. Every piece follows the same rules:

- drawn on a 48×48 grid,
- flat fills only, with no outlines, highlights or detail lines,
- built from circles, almond leaves, rounded rectangles and simple curves,
- at most three palette colors,
- any tilt is applied where the piece is placed, never inside the drawing.

Illustrations appear only on standalone pages such as sign-in and the party page, plus the hat shown while names are drawn. Other app pages keep to the snow.

## People

- People show their Discord picture: the server avatar, then their own. Anyone without one gets the first letter of their name.
- A picture always sits next to the name, never alone, except in the account menu.
- **Garland** (`src/components/garland.tsx`): people strung in giving order with arrows between them. It's the one way to show who gives to whom, in past years and in **Check matches**. A closed circle ends with a faded "back to" the first person.
- Gold marks the person being asked about.

- **Gift tag** (`src/components/gift-tag.tsx`): the one place that says who someone is giving to. It hangs face down until it's turned over, and a cookie remembers which side was up.
- **Letter** (`src/components/letter.tsx`): paper under the tag with the wishlist or the questions, in dark ink. On wide screens it's always the same height as the panels beside it: long lists scroll inside, and short ones leave blank ruled lines. Phones show three wishes and a **Show all** button instead, since a scrolling box inside a scrolling page is easy to get stuck in.
- **Stocking shelf** (`src/components/stocking-shelf.tsx`): everyone in an exchange, looking out of a stocking.

## Motion

- Motion shows what just happened: a tag flips, a bead gets strung on, a box opens. Nothing moves only for decoration except the snow, lights and stockings.
- Everything that moves is started by a tap, apart from those and the tag's first swing.
- Drawing names takes about two seconds, so there's time to watch people hop into the hat. The draw itself is nearly instant.
- The party page is the exception to restraint: a spinning wreath, a gift box, confetti and bells.
- Animations always play. The site doesn't follow the device's reduced motion setting.

## Lights and stockings

A string of lights hangs across the top of every page (`src/components/light-string.tsx`). On signed-in pages it hangs from the top bar, like stockings from a mantel, so it never covers the menu.

- `lightString` in `src/components/lights.ts` picks the layout from a seed: where the hooks are, how far the wire sags, and which stockings hang where. It's different on each load.
- The seed is picked on the server, so nothing jumps while the page loads or changes between pages.
- There's always a stocking in the middle, so phones get one too.
- Add a stocking by adding an entry to `STOCKINGS`.

## Snow

- **Falling snow:** a canvas behind the page content (`src/components/snowfall.tsx`). Cards are opaque, so flakes pass behind them. It pauses off-screen or in a hidden tab.
- **Snowflake library:** `src/components/snowflakes.ts` lists each flake design with a relative `chance`, a size range and a draw function. Each new flake picks a design by weighted random. Add a design by adding an entry.

## Layout

- A top bar with Home, Wishlist and Servers. Sign-out lives in the account menu.
- Only real things are boxed: the match, the draw, forms. Lists such as servers, people and wishlists are plain rows under a heading.
- Layouts collapse to one column on phones, and the page never scrolls sideways.

## Writing

- Name things the way people think of them: "server", not "group"; "Draw names", "Lock in matches", "Check matches", "Send matches".
- Headings say what's there. No slogans, and no subtitle unless it helps someone act.
- Exchanges show **Drawing names**, **Matched** or **Done**. Past years show **Complete** or **Partial**.
- Forms use visible labels and a short hint only where a field needs explaining. No placeholder examples.
- Avoid pronouns for other people ("See wishlist", not "See her wishlist").
- Confirmations use the app's own dialog and say exactly what will happen.
