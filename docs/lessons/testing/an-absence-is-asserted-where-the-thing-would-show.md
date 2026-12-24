# An absence is asserted where the thing would show

The board's composer keeps what is written for each place: a topic's own
field, and the reply field under each message. A spec said a reply's words
are "not carried into the field for a message of the topic's own". It wrote
in the reply field and expected the topic's field, already on screen, to be
empty.

That field's editor reads the composer's words once, when it is made. Words
filed under the wrong place could not show in it. Keying every place of a
topic the same left the case green. The fault it was written for would have
shipped.

- Before asserting that something is absent, find where it would appear if
  the code were wrong, and look there. Here that meant opening another topic
  and coming back, so the editor is made again from what the composer holds.
- A case that asserts an absence is watched failing like any other. When no
  earlier version of the code fails it, break the line it guards and run it.
