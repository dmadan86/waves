# Tell Waves — Voice Expense Experience Redesign

## 1. Objective

Redesign the existing Tell Waves screen into a premium, voice-first expense entry experience.

The experience must be simple enough for a child or an elderly person to use without instructions.

The primary user journey should be:

**Speak → Review → Save**

Minimise user interactions, unnecessary decisions, visual clutter and typing.

## 2. Before implementation

- Analyse the existing codebase, navigation, design system, voice recognition pipeline and expense creation APIs.
- Reuse existing components, business logic, AI services and state management wherever possible.
- Do not introduce a new framework or duplicate existing functionality.
- Preserve all currently supported expense types, languages, currencies, groups and spaces.
- Follow the existing project architecture.
- Implement production-ready functionality, not mocked behaviour.

## 3. Design principles

- Mobile-first, single-column layout.
- Premium, friendly and minimal interface.
- Support the existing light and dark themes.
- Use existing Waves brand colours.
- Avoid excessive gradients, shadows, cards, borders and decorative text.
- Maintain consistent typography and spacing.
- One prominent primary action per screen.
- Place monetary amounts on the right.
- Keep interactive controls within comfortable thumb reach.
- Maintain accessible touch targets of at least 44 × 44 logical pixels.

## 4. Voice session states

Implement the experience as a state machine:

- Ready
- Listening
- Processing
- Clarification required
- Review
- Saving
- Saved
- Error

Transitions must be smooth and must not create unnecessary navigation between screens.

### State 1: Ready

Display:

- Header: Tell Waves
- Close button
- Animated Waves companion in the centre
- Heading: "Just tell me."
- Example: "Chai 30, auto 120"
- Primary button: Start speaking
- Secondary option: Or type an expense

Avoid displaying expense forms, category selectors or destination selectors upfront.

When opened from a microphone shortcut, automatically start listening if permission has already been granted and the platform permits it.

### State 2: Listening

Display:

- Animated companion
- Real-time, microphone-responsive waveform
- Listening indicator
- Live transcription in large, readable text
- Finish speaking button
- Cancel option

Requirements:

- Display partial speech recognition results immediately.
- Automatically detect when the user has finished speaking.
- Support manual completion.
- Support multiple expenses in a single sentence.
- Handle natural pauses without prematurely stopping recognition.
- Support all currently available languages and mixed-language speech.
- Never simulate waveform activity when actual audio amplitude is available.

### State 3: Processing

Keep the companion visible to maintain visual continuity.

Display:

- Gentle processing animation
- "Getting it ready..."
- Recognised transcript

Do not use a full-screen blocking loader.

Process the transcript using the existing expense extraction pipeline.

### State 4: Review

Display the recognised sentence in a compact, editable section.

Display extracted expenses as compact rows:

- Category icon on the left
- Expense description
- Category and date in secondary text
- Amount on the right
- Edit indicator

Example:

Coffee — ₹120  
Food & drink · Today

Auto — ₹180  
Transport · Today

Automatically populate supported fields from the transcript and existing user preferences:

- Amount
- Currency
- Description
- Category
- Date
- Payer
- Participants
- Split method
- Account
- Group or space
- Expense type

Show a compact destination selector.

Primary action:

"Save 2 expenses · ₹300"

Keep additional fields hidden unless the user explicitly opens an expense or a field needs clarification.

Do not require the user to confirm each valid field individually.

### State 5: Clarification required

Ask questions only when information necessary to create a correct expense is missing or ambiguous.

For example:

"Which amount did you mean?"

- ₹30,044
- ₹3,004
- ₹344
- Enter a different amount

Display the clarification inline against the affected expense.

Do not open a chatbot conversation or restart the entire entry process.

Generate suggested values from actual recognition alternatives or extraction evidence. Never invent arbitrary alternatives.

Block saving unresolved expenses, but allow the user to remove them or save other valid expenses explicitly.

### State 6: Editing

Tapping an expense opens a compact bottom sheet.

Allow editing all applicable fields, including:

- Description
- Amount
- Currency
- Category
- Date
- Account
- Payer
- Participants and split
- Group or space
- Existing optional fields

Provide:

- Done
- Remove expense

Update the review immediately after editing.

### State 7: Saved

After a successful save:

- Display a subtle animated success checkmark.
- Provide haptic feedback where supported.
- Show the number of expenses saved and their total.
- Provide an Undo action where supported safely.
- Keep the user within the same voice session.

Display:

"All set."

Primary action: Say another

Allow the user to continuously add expenses without closing and reopening Tell Waves.

Never display a success state until the existing persistence layer confirms that the operation succeeded.

## 5. Animated Waves companion

Create a reusable animated companion component.

The companion should be:

- Original
- Friendly
- Minimal
- Recognisable as part of the Waves brand
- Suitable for an adult financial application
- Not overly cartoonish

Start with the water-drop character from the approved design, but separate character assets from the interaction logic so alternative designs can be introduced easily.

Required animation states:

| State         | Animation                                          |
| ------------- | -------------------------------------------------- |
| Idle          | Gentle breathing and occasional blinking           |
| Listening     | Subtle movement responding to microphone amplitude |
| Processing    | Calm rhythmic pulse                                |
| Clarification | Slight attentive expression                        |
| Success       | Gentle smile and checkmark transition              |
| Error         | Neutral, reassuring expression                     |

Prefer the animation technology already used in the codebase. If required, evaluate Rive or Lottie against existing native animation capabilities.

Do not introduce heavy 3D rendering solely for this feature.

## 6. Animation guidelines

- Screen transitions: 200–300 ms
- Bottom sheet transitions: 250–350 ms
- Success animation: approximately 500 ms
- Smooth, continuous waveform animation
- Subtle spring animation when expense rows appear
- No excessive bouncing or distracting motion
- Never delay saving or processing to complete an animation
- Respect operating-system reduced-motion settings
- Stop animation when the screen is backgrounded or unmounted

## 7. Error handling

Handle the following scenarios gracefully:

- Microphone permission denied
- Speech recognition unavailable
- No speech detected
- Background noise
- Unsupported language
- Missing amount
- Ambiguous amounts
- Invalid currency
- Unrecognised participants
- Missing group or account
- AI service unavailable
- Network failure
- Partial save failure
- Duplicate save requests
- App interruption during recording

Preserve the user's transcript and unsaved expenses whenever possible.

Provide a typing fallback if voice recognition is unavailable.

## 8. Architecture

Separate presentation, animation, recognition and expense creation logic.

Suggested component responsibilities:

- TellWavesScreen
- VoiceSessionController
- WavesCompanion
- AudioWaveform
- LiveTranscript
- ExpenseReviewList
- ExpenseReviewRow
- ExpenseClarification
- EditExpenseSheet
- DestinationSelector
- SessionReceipt
- VoiceSessionError

Adapt these names and boundaries to match the existing project conventions.

The VoiceSessionController should manage:

- Session lifecycle
- State transitions
- Recognition events
- Partial and final transcripts
- Expense extraction
- Clarification
- Draft expenses
- Save operations
- Retry and cancellation
- Resource cleanup

Reuse existing recognition and expense services instead of implementing competing pipelines.

## 9. Performance and security

- Avoid unnecessary re-rendering during audio processing.
- Keep animations smooth on budget Android devices.
- Throttle waveform updates appropriately.
- Release microphone resources immediately after listening.
- Stop processing when a session is cancelled.
- Prevent duplicate expense creation through existing idempotency mechanisms or introduce one where necessary.
- Preserve existing authorisation rules for family, company and group expenses.
- Do not expose sensitive transcripts or financial information in production logs.
- Respect existing audio retention and privacy policies.
- Preserve existing offline functionality.

## 10. Testing

Write unit, integration and end-to-end tests covering:

- Single expense
- Multiple expenses
- Mixed-language speech
- Different currencies
- Personal expenses
- Group expenses
- Family expenses
- Company expense claims
- Ambiguous amounts
- Missing information
- Editing extracted expenses
- Changing destinations
- Saving multiple expenses
- Continuous voice sessions
- Undo
- Offline behaviour
- Network failure
- Duplicate submission
- Cancellation
- Microphone permission failure
- Dark and light themes
- Reduced-motion accessibility
- Screen readers and larger system font sizes

## 11. Acceptance criteria

The implementation is complete when:

- A user can add a valid expense with no more than two taps after opening the screen.
- Multiple expenses can be spoken and saved together.
- No unnecessary fields are displayed by default.
- Clarification appears only when required.
- All existing expense functionality is preserved.
- Users can continue adding expenses in the same voice session.
- Actual microphone input drives the listening animation.
- No duplicate expenses are created.
- Errors are recoverable without losing the user's input.
- The interface works across supported iOS and Android devices.
- Existing automated tests continue to pass.

## 12. Implementation approach

1. Analyse the existing implementation.
2. Identify reusable components and services.
3. Produce a short implementation plan with affected files.
4. Implement the voice session state machine.
5. Implement the redesigned screens and companion animations.
6. Integrate real speech recognition and expense extraction.
7. Integrate persistence and error recovery.
8. Implement accessibility and performance improvements.
9. Add automated tests.
10. Run linting, type checking and tests.
11. Review the final mobile screens on both platforms.

Do not stop after producing an implementation plan. Implement and verify the feature.

At the end, provide:

- Summary of changes
- List of modified files
- Architectural decisions
- Test results
- Screenshots or recordings, where available
- Known limitations
