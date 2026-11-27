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

**Scenario**:
A real-life situation a Guardian chooses from the catalogue — a new sibling,
the dark, a pet dying. The thing a Guardian believes they have a problem with.
_Avoid_: topic, category, use case

**Skeleton**:
The authored, psychologist-reviewed narrative structure behind a Scenario. Its
arc is fixed; generation fills it and never invents it. Carries a clinical
sign-off recording which clinician approved it and when.
_Avoid_: template, outline, prompt

**Short Skeleton**:
A six-beat Skeleton carrying a complete arc, authored and clinically signed off
alongside its full-length counterpart. What a Guardian receives free: a whole
small Book, never a truncated one.

**Beat**:
One ordered narrative moment within a Skeleton. The unit a Skeleton is
authored in.

**Variant**:
An alternative treatment of a Beat, letting two children with the same Scenario
receive different stories.

**Intake**:
The short set of questions answered once per Story, specific to its Scenario —
the new baby's name, the due date, how the Child is reacting. Distinct from a
Profile: an Intake is about this moment, a Profile is about the Child.

**Situation**:
What a Guardian types into the Composer, in their own words, before anything
is resolved. A Situation is theirs; a Scenario is ours.
_Avoid_: prompt, request, query

**Composer**:
The open text entry a Guardian meets first, on the Home and at the head of
the story flow. The front door — never an author: what is typed opens a
Conversation, which maps it to an authored Skeleton, and the model never
invents or reorders an arc (ADR 0006).

**Conversation**:
The back-and-forth the Composer opens: the Guardian says what is going on
and the product asks short questions back, in its own words, until it knows
the Scenario and has the Intake its Skeleton needs. At most five Guardian
turns, after which it writes the Blueprint. It replaces choosing a cover and
filling in a form: a Guardian who would rather not talk picks a Template
instead, and the catalogue is the fallback for a Conversation that cannot
land, never the way in. While it is talking the agent is a listener, not an
author: it may only rephrase authored Intake questions, every answer it
claims to have heard is re-validated against the authored question, and it
never describes or begins the Story — what it is allowed to write comes
afterwards, and only as Plan Lines. Crisis Routing and moderation run on
every Guardian turn, not only the first.
_Avoid_: chat, assistant, interview

**Mapping**:
Resolving a Situation to a Scenario, with a confidence and a record of any
Guardian override. Below the acceptable confidence the nearest two Scenarios
are offered and the Situation is kept as a content-ops signal.

**Blueprint**:
The plan shown before generation, and the one screen a Story is configured
on — the Scenario and how it was reached, the Cast, the arc, what the Story
is doing, the Intake as answered and the Lexicon it will use. Every part of
it is correctable without spending a Credit. Frozen on the Story when it
starts, as the record of what was confirmed.
_Avoid_: plan, preview (Preview is reading the Story itself)

**Plan Line**:
What one Beat does for one Child, in a sentence, as the Blueprint shows it.
Either **authored** — the fixed text of the Beat's Variant, which is what a
Template shows — or **composed**: written by an agent from what the Guardian
said in the Conversation. A composed line is not a caption: it steers the
slots its page is generated from, which is why correcting a Blueprint
changes the Book. Composition never touches which Beats there are or their
order, and every composed line is re-checked against the Child's
Sensitivities and Crisis Routing before a Guardian sees it; one that fails
is replaced by its authored line (ADR 0006).
_Avoid_: beat text, page summary, caption

**Template**:
A Scenario offered as a ready-made story, for a Guardian who would rather
not talk to anything tonight. It opens the same Blueprint with its authored
Plan Lines and whatever the Intake still needs, every field editable in
place. The second door, not the fallback — the fallback is the shelf a
Conversation hands over to when it cannot land.
_Avoid_: preset, starter, canned story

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
there is no style picker.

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

**Beat Library** / **Composition Grammar** / **Composed Skeleton**:
E20 only, gated on the coverage of Mapping. The decomposition of Skeletons
into separately signed-off Beats, the rules a valid assembly must satisfy,
and one such assembly pinned to a Story. How a Composed Skeleton is pinned is
ADR 0009, required before any E20 work starts.

**Credit**:
The unit a Guardian spends to generate. What one Credit buys, and whether
regenerating consumes one, is a billing decision rather than a domain one.

**Seat**:
One Clinician's access under an organisation's subscription.
