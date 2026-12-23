# Bramble

Personalised, clinically-reviewed illustrated stories that help a child through
a hard transition — a new sibling, a first day of school, a pet dying. One
durable profile per child; every story reuses it, and the same character
persists across every book.

## Language

### People

**Account Holder**:
The person who owns an account, its billing and its children's profiles. May be
a Guardian, a Clinician or a Gifter.
*Avoid*: user, owner, customer

**Guardian**:
An adult with authority over a Child, able to consent on their behalf. May be a
parent, grandparent, foster carer or adoptive parent. Usually but not always
the Account Holder.
*Avoid*: parent (fine in interface copy, never in the model), caregiver

**Guardianship**:
The link granting an adult authority over a Child. Granted, transferred and
revoked independently of any account, so a Child keeps their Profile,
Character Sheet and Library when the adults around them change.

**Child**:
The person a story is about and whose likeness is its Hero. Never holds an
account, never signs in, never has contact details recorded.
*Avoid*: kid, subject, recipient

**Clinician**:
An Account Holder who generates stories for children under professional care
rather than their own. A therapist, preschool teacher, OT or paediatric
practitioner.
*Avoid*: practitioner, therapist, professional

**Caseload**:
The set of Children a Clinician may generate for, each admitted by explicit
Guardian consent.

**Gifter**:
Someone who buys a Book for a Child they do not have authority over. Buys
through a Guardian's shared link, never by creating a profile.

### The child's record

**Profile**:
The durable record of one Child — their name, age, pronouns, appearance,
family, world and reading level. Built once and reused by every Story. The
product promise is that it is never re-entered.
*Avoid*: Story DNA (good marketing, ambiguous in the model), character data

**Profile Version**:
An immutable snapshot of a Profile. A Child's hair changes and they get older;
each Story is bound to the version current when it was generated, so earlier
Books are never retroactively altered.

**World Details**:
The optional parts of a Profile that can be written into a story — siblings,
pets, comfort object, best friend, favourite colour, animal and food.

**Family Structure**:
The shape of the Child's household, which decides the adult cast of a story.
Never assumed, never defaulted to a mother and a father.

**Sensitivities**:
Topics, words and triggers a Guardian has declared off-limits for one Child.
A hard constraint on generation, distinct from platform-wide safety rules.
*Avoid*: blocklist, filters, preferences

**Lexicon**:
The family's own words, reused verbatim in a Story: each term pairs what we
would say with what this family says — "Baba", not "Dad"; "Wubbie", not "the
blanket". At most six. Declared by a Guardian, so part of the Profile and
versioned with it; moderated on entry and on every edit, because it is
written straight into a Child's Book.
*Avoid*: vocabulary (that is Reading Level), glossary, nicknames

**Temperament**:
A Guardian's declared account of how their Child copes — approach or avoid,
self-soothes or needs an adult, whether humour helps. Part of a Profile, in
plain language, never a clinical label or a score. Selects the Variant of a
Beat. Not yet captured (E18, R2).
*Avoid*: personality, assessment, profile type

**Observation**:
Something the product inferred rather than was told, carrying its source and
the Story it came from. Append-only, never written into a Profile Version
(ADR 0007), always correctable, never a diagnosis. Not yet recorded (E18,
R2).

**Guardian State**:
How much capacity the adult has for tonight's reading. Sets a Story's length
within the Age Band's range and the register of the Parent Letter. Per
Story, never stored on the Child. Not yet asked (E18, R2).

**Age Band**:
The developmental range a Skeleton is written for. Chooses the Skeleton and
decides how the Hero is drawn. Taken from the Child's actual age.

**Reading Level**:
The vocabulary and sentence complexity a Child can read. Independent of Age
Band: it governs the words a Story uses, never which Story they get or how old
they look in it. A Child may read well below or above their years without ever
being drawn as the wrong age.

### Story content

**Brief**:
What the Conversation gathered, or what a Template prefilled: a one-line
summary of what this Story is about, plus a handful of labelled notes. The
only thing a Story is composed from besides the Profile. The agent chooses
its own labels — there is no fixed set of fields, because there is no fixed
set of situations (ADR 0009).
*Avoid*: form, answers, intake

**Arc**:
The shape of one Story, composed for one Child from its Brief: a working
title and one Plan Line per page. The kind sets a ceiling on pages (a Short
Story at most six, a Full Book at most twelve); what each page is comes from
the conversation, and a page can be added, rewritten or removed up to that
ceiling until the Story is finalised. The Arc is what a Guardian
confirms, what is frozen on the Story at start, and the only thing each page
is generated from.
*Avoid*: outline, structure, skeleton

**Shape**:
The kind of story an Arc is: one of five, authored as data — Hard feeling,
Challenge, Kindness, Curiosity, Adventure. Each fixes the movement of a
six- or twelve-Beat Arc, whether the composer may invent plot, and whether
the Story ends on a Takeaway. Hard feeling is the arc every Story had before
Shapes, and invents nothing and teaches nothing. A Situation about loss,
serious illness, separation, abuse or fear is held to Hard feeling by the
heavy-topic lock, decided on the server; so is one that cannot be
classified. Realises what was once called the Arc Library, without clinical
sign-off.
*Avoid*: genre, template, arc type

**Storyline**:
The Shape, a one-sentence premise and the Takeaway, shown at the top of the
Blueprint above the Arc, editable there for free, and frozen on the Story
with the rest of the Blueprint.
*Avoid*: synopsis, logline, summary (the Brief has the summary)

**Takeaway**:
The one thought the Child is left with, said or thought by the Hero on the
last Page — never the narrator's comment and never on an earlier Page.
Absent on a Hard feeling Story. Checked against the Child's Sensitivities
like every Plan Line; one that fails is the Shape's plain Takeaway.
*Avoid*: moral, lesson, message

**Plan Line**:
What one page of the Story does for this Child, in a sentence, as the
Blueprint shows it. Not a caption: a composed page has no authored text, so
its line is the whole of what it is written from, which is why correcting a
Blueprint changes the Book. Every line is capped short, stripped of template
syntax, and re-checked against the Child's Sensitivities and Crisis Routing
before a Guardian sees it and again on the way into the Story; one that fails
is replaced by the plain arc's line for its position.
*Avoid*: beat text, page summary, caption

**Scene Note**:
What the illustrator is told about one page: the moment, who is in it, the
framing and the Text Well, written by the agent from the page's text. The
page's words are never sent to the illustrator, so no lettering is painted.
*Avoid*: image prompt, caption, description

**Plain arc**:
The generic arc a Story falls back to, line by line, when a composed line is
refused or the agent cannot be reached at all. Each Shape has its own. Deliberately dull and always
complete: a Guardian is left with a plan they can read and correct, never an
error. The Blueprint says which lines are theirs and which are the plain
ones.
*Avoid*: default, fallback story

**Beat**:
One ordered narrative moment: one page, one Plan Line. The unit an Arc is
composed in.

**Scenario** / **Template**:
A catalogue entry: what a kind of week is usually about, and the handful of
things usually worth knowing about it. A starting point for a Guardian who
would rather not talk to anything tonight — tapping one opens a prefilled
Brief and a few plain prompts, they change it to fit, and from there the
Story is composed exactly as a conversation's is. A Template contributes the
Brief and nothing else: it is not a ready-made book and not a kind of Story
(ADR 0009).
*Avoid*: preset, canned story, topic, category

**Skeleton** / **Variant**:
Historical. The authored, psychologist-reviewed structure a Story used to be
assembled from, with each Beat's prose written out and slots left for the
model. It carried the subject matter as well as the shape, which is why every
family was sorted into the nearest of N books; ADR 0009 replaced it with
composition. Stories made before that still pin one and are generated from it
unchanged.

**Short Story**:
A complete six-page arc. What a Guardian receives free: a whole small Book,
never a truncated one (ADR 0004). The Full Book is twelve.

**Situation**:
What a Guardian types, in their own words. Recorded verbatim on the Story as
the record of what was asked for. A Situation is theirs; a Brief is what we
understood of it.
*Avoid*: prompt, request, query

**Composer**:
The open text entry a Guardian meets first, on the Home. The front door: what
is typed opens a Conversation. The Child it is for is named inside it.

**Conversation**:
The back-and-forth the Composer opens: the Guardian says what is going on and
the product asks short questions back, in its own words, about this child and
this week. It is not matching what they say against anything — there is no
catalogue to land on — and it keeps a Brief of what it learns. At most five
Guardian turns, after which the Brief goes to the Blueprint as it stands.
While it is talking the agent is a listener, not an author: it never
describes or begins the Story. Crisis Routing and moderation run on every
Guardian turn, not only the first. After the Preview the same Conversation
continues as an editor: a Guardian says what should be different and the
agent turns it into actions — rewrite or redraw a page, add or remove one,
change a Story Setting — carried out through the same writer, gates and
illustrator the Story was made with (ADR 0012).

A Conversation is **kept**, and is the unit a Guardian returns to. It is a
row with its own address under the Home (`/home/<id>`): the turns, the Brief,
the plan and the Form chosen on the Blueprint live on it, the server appends
to it, and a Guardian can close the laptop and reopen the same telling,
whatever it is about to become. A Guardian may have several, one per thing
they wanted to tell. The reply streams as it is written.
*Avoid*: chat, assistant, interview, session

**Blueprint**:
The plan shown before generation, and the one screen a Story is configured
on — the title, what we understood, the Cast, the Arc, the notes the
Conversation gathered, the Story Settings and the Lexicon it will use. Every
part of it is correctable without spending a Credit. Frozen on the Story when
it starts, as the record of what was confirmed — and, for a composed Story,
as the only record of the Arc it was generated from. An edit made by talking
after the Preview amends it, so it stays the record of the Story as it now
stands.
*Avoid*: plan, preview (Preview is reading the Story itself)

**Crisis Routing**:
Halting generation and surfacing real-world resources when an input signals
abuse, self-harm or severe risk. Never a story, never a soft landing. Runs on
a Situation before Mapping: a routed Situation never reaches a Skeleton.

**Medical Disclaimer**:
The statement that a Story is not therapy and not diagnosis, shown on
sensitive Scenarios.

### Story Settings

**Story Settings**:
The handful of per-Story choices that shape how a Story is told and drawn,
never what it is about: Format, Mood, Setting, Light and Season. Every one has
a default, none is asked before the first Preview (ADR 0008), all live in the
Brief, are shown on the Blueprint and are frozen when the Story starts. Per
Story only; never an account default (ADR 0011).
*Avoid*: options, preferences, style, config

**Influence**:
What one Story Setting value contributes to generation: a short fragment for
the writer and one for the illustrator, appended to a generic system prompt.
Data, not code; one per value.
*Avoid*: modifier, prompt snippet, style prompt

**Format**:
The shape of a Book's page: portrait, landscape or square. Decides the size
every illustration and the Cover are drawn at, the geometry of every Edition
and the reader's layout. Character Sheets are not pages and keep their own
shape.
*Avoid*: ratio, aspect, orientation, screen size

**Mood**:
The single emotional register of a Story: gentle, playful, brave, cosy or
silly. Shapes the prose and the lighting, palette and pacing of the art,
never the drawing style, which is the House Style's.
*Avoid*: tone, vibe, feel

**Setting**:
Where a Story's pictures live: everyday, nature, dreamlike or adventure.
Distinct from World Details, which are the real people, pets and things in
the Child's life.
*Avoid*: world, scene type, theme, backdrop

**Light**:
The time of day the pictures are lit for: morning, daylight, golden hour,
dusk or night.
*Avoid*: lighting, palette, time

**Season**:
The season the pictures are set in: spring, summer, autumn or winter.
Defaults from the date the Story is made.

### Illustration

**Hero**:
The Child as they appear in their own stories. The character the Child
recognises as themselves.

**Supporting Cast**:
Every other recurring character drawn from a Profile — a sibling, a pet, a
guardian, a best friend.

**Character Sheet**:
The canonical visual reference for one Hero or Supporting Cast member, fixed
from Profile traits and reused on every page of every Book. Keeping a Child
recognisable across pages and across years is the product's central
difficulty.
*Avoid*: reference image, model sheet, avatar

**House Style**:
The single visual style every illustration is drawn in. Owned, not chosen —
there is no style picker. It is carried by the illustration prompt and by
the Character Sheet every Page is drawn from; there is no style adapter and
nothing per-Story to configure except the Story Settings, which vary the
lighting, palette and setting of the pictures inside it (ADR 0012).

**Art QA**:
Automatic rejection of a failed illustration — wrong character, malformed
anatomy, stray text — before a Guardian ever sees it.

**Text Well**:
The quiet band at the bottom of every illustration, about a third of its
height, that the illustrator leaves free of faces, objects and lettering so
the page's words can be set over it. On the Cover it sits at the top, for the
title. The same place on every page; never a choice.
*Avoid*: caption area, text box, overlay, safe zone

### The thing being made

**Story**:
A Skeleton filled with one Profile Version and one Intake. Mutable while in
progress: pages can be regenerated and text edited. Becomes a Book when
finalised.
*Avoid*: draft, project, generation

**Book**:
A finalised, immutable Story. The thing a Child reads and re-reads. Later
changes to a Profile never alter an existing Book.

**Page**:
One unit of a Story carrying its own text and its own illustration, each
regenerable without the other.

**Edition**:
One rendering of a Book for a particular medium — web reader, screen PDF,
print-at-home, hardcover, Read-Along. Several Editions, one Book. The web
reader and the screen PDF are rendered by a job the moment a Story is
finalised, so a Book is readable and downloadable without anyone asking for
it; a Read-Along is made when asked for. A Film is not an Edition: it is its
own thing, made by its own flow.

**Read-Along**:
An Edition of a finalised Book: the Book read aloud as a video. Its Pages as
baked frames with their words in the Text Well, moved by a Camera Move, with
Narration in a Voice the Guardian picks when asking for it, and the Cover as
it opens. No new art and no new text; no Ambience. One per Book and Voice.
What "Film" meant before Films moved (ADR 0014).
*Avoid*: Film, video edition, audiobook, slideshow

**Film**:
A Story told as generated motion, one Shot per Beat: each Shot's still moved
by a video model following its Motion Note, its Narration spoken over it,
the Cover a still with the title and a Camera Move. Made from the same
Profile, Character Sheet, Brief, Arc and Storyline as a Book, by the same
writer and illustrator, so the Hero is the same Hero. A Guardian confirms
the Blueprint and every setting including the Voice, sees the Storyboard,
presses Animate, watches the Film and accepts it; only then is it in the
Library beside the Books, and nothing changes it afterwards. The Parent
Letter is not in it. Short (six Shots) or full (twelve), like a Book.
A Film made before Films moved is its Pages' art moved by a Camera Move; it
stays in the Library and plays as it did (ADR 0014).
*Avoid*: video, animation, clip, AI video, video edition

**Shot**:
One Beat of a Film: a still, a Motion Note, a Narration and a clip. Its
words are short — about twenty at most, at the Child's Reading Level — so
the Narration runs about eight seconds. Its still is drawn by the same
illustrator from the Scene Note and the Character Sheet, at the Format's
aspect, edge to edge: a Shot has no Text Well.
*Avoid*: scene, clip, frame, page

**Motion Note**:
What moves in a Shot's still, written by the writer beside the Scene Note
and editable on the Storyboard: one small action, only people already in
the still, the camera fixed, nothing new entering the frame. Checked against
the Child's Sensitivities like any other line. The only thing the video
model is told; it is never given the Shot's words.
*Avoid*: animation prompt, motion prompt, direction

**Storyboard**:
A Film's stills, words and Motion Notes, shown to the Guardian in order
before any animation is paid for. Where a wrong picture is redrawn (within
the illustration retry budget) and a Motion Note rewritten, for free. The
Film waits here until the Guardian presses Animate.
*Avoid*: preview, draft, contact sheet

**Camera Move**:
How a still is moved on screen: a Read-Along's Pages, a Film's Cover, and
every Page of a Film made before Films moved: a slow push, a drift, a
settle. Chosen by rule from the Page's position and the Mood, never
by the agent and never told to the illustrator. Applied to the picture,
never to the people in it.
*Avoid*: animation, effect, Ken Burns

**Narration**:
The spoken reading of one Shot of a Film, or one Page of a Read-Along, in
the Voice chosen for it, generated once and kept with it like its art. Sets
its length on screen; for a Shot, the length its clip is animated for. A Guardian's own voice is a later thing (E8.2).
*Avoid*: TTS, audio, voiceover

**Form**:
Whether a Story is being made into a Book or a Film. Fixed when the Story is
started, by the choice made on the Blueprint; never changed. Distinct from
kind (short or full) and from Format (the page's shape).
*Avoid*: type, mode, output, medium

**Voice**:
The stock voice a Film is narrated in. A Story Setting of a Film only,
chosen on the Blueprint before generation, since there is no Preview to
change it after.
*Avoid*: narrator, speaker, TTS voice

**Ambience**:
One licensed background track chosen by a Film's Mood, played low under the
Narration. Never generated, never in the reader.
*Avoid*: soundtrack, music, score

**Cover**:
A Book's title and hero illustration.

**Parent Letter**:
The closing page written for the adult, not the Child: what the story is
doing, how to use it, and prompts for the conversation that follows.

**Finalise**:
Approving a Story and locking it into a Book, which renders its Editions. The
point after which content stops changing.
*Avoid*: approve and lock, publish, complete

**Revision**:
A new Story cloned from a Book's frozen Blueprint and pages so a Guardian can
keep editing — rewrite, add or remove a page, change a Story Setting — and
finalise a new Book. The original Book is untouched (ADR 0002) and both sit
in the Library.
*Avoid*: edit, new version, update

**Preview**:
Reading a Story in full before finalising it. A Guardian always previews
before a Child sees anything.

### The product surface

**Home**:
The signed-in Guardian's main screen, and the Conversation surface: one
Composer with the Child named inside it, the desk of open tellings beside
it, and a few Templates under it. Nothing else — the shelf is the Library's,
and Book or Film is chosen on the Blueprint, not here. It used to be a
dashboard with two doors; a tired parent did not know where to start.
*Avoid*: dashboard, app home, portal

**The hand**:
Bramble's design language. Ink on paper rather than flat pastel cartoon: one
stroke weight, one marker colour, hard ink shadows instead of blurs, pencil
marginalia, and icons drawn in-house rather than taken from an icon set.
Night is the default page and the switch turns it over. Defined in
`packages/ui/src/styles/globals.css` and shown at `/design`.
*Avoid*: theme, skin, style guide

**Waitlist**:
The pre-launch list of adults who left an email on the landing page. A
Waitlist entry is not an account and is linked to no Child.
*Avoid*: waiting list, leads, subscribers

### Continuity and commerce

**Library**:
Every Book and Film belonging to one Child, in the order they were made.

**Series**:
A named, ordered run of Books sharing a Hero and Supporting Cast, carried on
the covers. What turns a purchase into an attachment.

**Canon**:
What earlier Books in a Series established, available to later Stories so one
can refer back to how brave the Child was at the dentist.

**Milestone Prompt**:
A nudge to make a new Story, triggered by a birthday, the start of school or a
season.

**Outcome**:
A Guardian's answer to whether a Book helped — yes, no, or not sure — asked at
most once per Book and never required. Append-only; an input to the next
Story for that Child. Not yet asked (E19, R3).
*Avoid*: feedback, rating, review

**Credit**:
The unit a Guardian spends. Every price is in Credits and held in one table:
a Short Book 20, a Full Book 40, a Read-Along 15 or 25, a Short Film 100
(20 at Storyboard, 80 at Animate), a Full Film 180 (20 and 160), a Shot
redo beyond the three included 5. Kept in the Credit ledger, which is the
truth about what an Account Holder can make: each grant is a lot with an
expiry (or none), a spend draws from the lots that expire soonest, and the
balance is what remains in unexpired lots, never below zero. A failure on
Bramble's side refunds the charge in full. Blueprint and Storyline edits
are free. A new Account Holder is given 20, which never expire. Credits are
bought as a pack (100 for $15, 300 for $39; they last twelve months) or a
monthly plan ($15 for 150, $29 for 320; each month's carry over one month);
a refunded purchase takes back what is left of it. An Account Holder who
has bought Credits is paid: what they make from then on carries no
watermark, and they get the larger retry budget.
*Avoid*: token, coin, point, unlock

**Seat**:
One Clinician's access under an organisation's subscription.