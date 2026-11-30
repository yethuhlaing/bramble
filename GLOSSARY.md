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
_Avoid_: user, owner, customer

**Guardian**:
An adult with authority over a Child, able to consent on their behalf. May be a
parent, grandparent, foster carer or adoptive parent. Usually but not always
the Account Holder.
_Avoid_: parent (fine in interface copy, never in the model), caregiver

**Guardianship**:
The link granting an adult authority over a Child. Granted, transferred and
revoked independently of any account, so a Child keeps their Profile,
Character Sheet and Library when the adults around them change.

**Child**:
The person a story is about and whose likeness is its Hero. Never holds an
account, never signs in, never has contact details recorded.
_Avoid_: kid, subject, recipient

**Clinician**:
An Account Holder who generates stories for children under professional care
rather than their own. A therapist, preschool teacher, OT or paediatric
practitioner.
_Avoid_: practitioner, therapist, professional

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
_Avoid_: Story DNA (good marketing, ambiguous in the model), character data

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
_Avoid_: blocklist, filters, preferences

**Lexicon**:
The family's own words, reused verbatim in a Story: each term pairs what we
would say with what this family says — "Baba", not "Dad"; "Wubbie", not "the
blanket". At most six. Declared by a Guardian, so part of the Profile and
versioned with it; moderated on entry and on every edit, because it is
written straight into a Child's Book.
_Avoid_: vocabulary (that is Reading Level), glossary, nicknames

**Temperament**:
A Guardian's declared account of how their Child copes — approach or avoid,
self-soothes or needs an adult, whether humour helps. Part of a Profile, in
plain language, never a clinical label or a score. Selects the Variant of a
Beat. Not yet captured (E18, R2).
_Avoid_: personality, assessment, profile type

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
_Avoid_: form, answers, intake

**Arc**:
The shape of one Story, composed for one Child from its Brief: a working
title and one Plan Line per page. How many pages is fixed by the kind; what
each page is comes from the conversation. The Arc is what a Guardian
confirms, what is frozen on the Story at start, and the only thing each page
is generated from.
_Avoid_: outline, structure, skeleton

**Plan Line**:
What one page of the Story does for this Child, in a sentence, as the
Blueprint shows it. Not a caption: a composed page has no authored text, so
its line is the whole of what it is written from, which is why correcting a
Blueprint changes the Book. Every line is capped short, stripped of template
syntax, and re-checked against the Child's Sensitivities and Crisis Routing
before a Guardian sees it and again on the way into the Story; one that fails
is replaced by the plain arc's line for its position.
_Avoid_: beat text, page summary, caption

**Plain arc**:
The generic arc a Story falls back to, line by line, when a composed line is
refused or the agent cannot be reached at all. Deliberately dull and always
complete: a Guardian is left with a plan they can read and correct, never an
error. The Blueprint says which lines are theirs and which are the plain
ones.
_Avoid_: default, fallback story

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
_Avoid_: preset, canned story, topic, category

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
_Avoid_: prompt, request, query

**Composer**:
The open text entry a Guardian meets first, on the Home and at the head of
the story flow. The front door: what is typed opens a Conversation.

**Conversation**:
The back-and-forth the Composer opens: the Guardian says what is going on and
the product asks short questions back, in its own words, about this child and
this week. It is not matching what they say against anything — there is no
catalogue to land on — and it keeps a Brief of what it learns. At most five
Guardian turns, after which the Brief goes to the Blueprint as it stands.
While it is talking the agent is a listener, not an author: it never
describes or begins the Story. Crisis Routing and moderation run on every
Guardian turn, not only the first.

A Conversation is **kept**, and is the unit a Guardian returns to. It is a
row with its own address (`/stories/new/<id>`): the turns, the Brief and the
plan live on it, the server appends to it, and a Guardian can close the
laptop and reopen the same telling. A Guardian may have several, one per
thing they wanted to tell. The reply streams as it is written.
_Avoid_: chat, assistant, interview, session

**Blueprint**:
The plan shown before generation, and the one screen a Story is configured
on — the title, what we understood, the Cast, the Arc, the notes the
Conversation gathered and the Lexicon it will use. Every part of it is
correctable without spending a Credit. Frozen on the Story when it starts, as
the record of what was confirmed — and, for a composed Story, as the only
record of the Arc it was generated from.
_Avoid_: plan, preview (Preview is reading the Story itself)

**Crisis Routing**:
Halting generation and surfacing real-world resources when an input signals
abuse, self-harm or severe risk. Never a story, never a soft landing. Runs on
a Situation before Mapping: a routed Situation never reaches a Skeleton.

**Medical Disclaimer**:
The statement that a Story is not therapy and not diagnosis, shown on
sensitive Scenarios.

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
_Avoid_: reference image, model sheet, avatar

**House Style**:
The single visual style every illustration is drawn in. Owned, not chosen —
there is no style picker. It is carried by the illustration prompt and by
the Character Sheet every Page is drawn from; there is no style adapter and
nothing per-Story to configure.

**Art QA**:
Automatic rejection of a failed illustration — wrong character, malformed
anatomy, stray text — before a Guardian ever sees it.

### The thing being made

**Story**:
A Skeleton filled with one Profile Version and one Intake. Mutable while in
progress: pages can be regenerated and text edited. Becomes a Book when
finalised.
_Avoid_: draft, project, generation

**Book**:
A finalised, immutable Story. The thing a Child reads and re-reads. Later
changes to a Profile never alter an existing Book.

**Page**:
One unit of a Story carrying its own text and its own illustration, each
regenerable without the other.

**Edition**:
One rendering of a Book for a particular medium — web reader, screen PDF,
print-at-home, hardcover. Several Editions, one Book.

**Cover**:
A Book's title and hero illustration.

**Parent Letter**:
The closing page written for the adult, not the Child: what the story is
doing, how to use it, and prompts for the conversation that follows.

**Finalise**:
Approving a Story and locking it into a Book, which renders its Editions. The
point after which content stops changing.
_Avoid_: approve and lock, publish, complete

**Preview**:
Reading a Story in full before finalising it. A Guardian always previews
before a Child sees anything.

### The product surface

**Home**:
The signed-in Guardian's main screen: a page of the sketchbook with one
obvious thing to do — make a new story — plus the Children the stories are
about and the shelf of Books made so far. It used to be an illustrated room
whose furniture was the navigation; that read as a product for the child,
and the person signing in is the parent. The drawing stayed, the room went.
_Avoid_: dashboard, app home, portal

**The hand**:
Bramble's design language. Ink on paper rather than flat pastel cartoon: one
stroke weight, one marker colour, hard ink shadows instead of blurs, pencil
marginalia, and icons drawn in-house rather than taken from an icon set.
Night is the default page and the switch turns it over. Defined in
`packages/ui/src/styles/globals.css` and shown at `/design`.
_Avoid_: theme, skin, style guide

**Waitlist**:
The pre-launch list of adults who left an email on the landing page. A
Waitlist entry is not an account and is linked to no Child.
_Avoid_: waiting list, leads, subscribers

### Continuity and commerce

**Library**:
Every Book belonging to one Child, in the order they were made.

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
_Avoid_: feedback, rating, review

**Arc Library**:
Not built. A set of topic-agnostic arc shapes, authored and clinically signed
off, that composition would choose among rather than writing the arc itself —
the signed spine ADR 0009 gave up, put back without the subject matter that
made the old Skeletons a problem. It is the obvious thing to add if composed
arcs turn out to need a floor.

**Credit**:
The unit a Guardian spends to generate. What one Credit buys, and whether
regenerating consumes one, is a billing decision rather than a domain one.

**Seat**:
One Clinician's access under an organisation's subscription.
