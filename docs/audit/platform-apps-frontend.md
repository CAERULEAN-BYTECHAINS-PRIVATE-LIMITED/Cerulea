# Directory Audit: `platform/apps/frontend/`

Cerulea Studio: division gates, entry by intent, shell/sidebar, Steps 1 to 6, Deployment Manifest, disclosure levels, dashboard, pricing, admin, Cerulea AI, persistence and theme.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [platform/apps/frontend/src/components/studio/DivisionChooser.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/DivisionChooser.tsx)

**Requirements (1):**

- [ ] **STU-001** `P1`: The Studio host root shows the division chooser with three cards: dApps to /dapps, Enterprise to /enterprise and Government to /govt. Each card carries its title, a line that explains every term at first use and an Open control in the accent colour of the division.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-001** `P1`: Add automated test verifying: The Studio host root shows the division chooser with three cards: dApps to /dapps, Enterprise to /enterprise and Government to /govt. Each card carries its title, a line that explains every term at first use and an Open control in the accent colour of the division.

---

## [platform/apps/frontend/src/middleware.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/middleware.ts)

**Requirements (11):**

- [ ] **STU-002** `P1`: The three division paths rewrite into the Studio while the address stays on the division path through every move inside Studio.
- [ ] **STU-003** `P1`: A saved project opens at /<division>?project=<id>. The sign in redirect keeps the query string, so a person returns to the project after signing in.
- [ ] **STU-004** `P1`: The gate hands the division to server components through a request header and to client screens through a cookie, so the pricing page, the checkout and guest sign up know which division a visitor came from.
- [ ] **STU-005** `P1`: Each division locks its project type. Dapps is a decentralised application. Enterprise and Government are a private Blockchain network. Inside a division the type question never appears. The specification options stay visible inside Dapps and Enterprise as choices: a private option in Dapps and a publish option in Enterprise.
- [ ] **STU-006** `P1`: The template route and the module route accept the division and return the division templates first, then the shared ones. The module route withholds the parts of another division.
- [ ] **STU-007** `P1`: The workspace that serves a division comes first inside that division, and Cerulea opens one when none exists. A project lands in the workspace serving its division. A project never sits in a workspace of another division.
- [ ] **STU-008** `P2`: The division subscription gate checks one active subscription per division before opening /dapps, /enterprise or /govt, and sends an unsubscribed visitor to the pricing page of that division. The subscription state comes from Cerulea APIs billing.
- [ ] **STU-009** `P2`: The plan gate sends a free or planless account to /pricing and lets it reach /dashboard/billing. The Cerulea operator role passes every gate. No fixed test address and no test flag passes any gate.
- [ ] **STU-010** `P1`: The entitlements route and the Gate component resolve features and limits per division on the server from the workspace tier and its add-ons. The operator role holds every feature.
- [ ] **STU-011** `P1`: Public paths pass without sign in: authentication, pricing, the interface routes, framework assets, the icon set, the brand folder, the well-known folder, public documentation and robots.txt. The content security policy and the public path list admit the brand images and the icon files.
- [ ] **STU-012** `P1`: The /explorer path on the main host sends the reader to the Cerulea Explorer application. Studio holds no second Explorer.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-002** `P1`: Add automated test verifying: The three division paths rewrite into the Studio while the address stays on the division path through every move inside Studio.
- [ ] **STU-003** `P1`: Add automated test verifying: A saved project opens at /<division>?project=<id>. The sign in redirect keeps the query string, so a person returns to the project after signing in.
- [ ] **STU-004** `P1`: Add automated test verifying: The gate hands the division to server components through a request header and to client screens through a cookie, so the pricing page, the checkout and guest sign up know which division a visitor came from.
- [ ] **STU-005** `P1`: Add automated test verifying: Each division locks its project type. Dapps is a decentralised application. Enterprise and Government are a private Blockchain network. Inside a division the type question never appears. The specification options stay visible inside Dapps and Enterprise as choices: a private option in Dapps and a publish option in Enterprise.
- [ ] **STU-006** `P1`: Add automated test verifying: The template route and the module route accept the division and return the division templates first, then the shared ones. The module route withholds the parts of another division.
- [ ] **STU-007** `P1`: Add automated test verifying: The workspace that serves a division comes first inside that division, and Cerulea opens one when none exists. A project lands in the workspace serving its division. A project never sits in a workspace of another division.
- [ ] **STU-008** `P2`: Add automated test verifying: The division subscription gate checks one active subscription per division before opening /dapps, /enterprise or /govt, and sends an unsubscribed visitor to the pricing page of that division. The subscription state comes from Cerulea APIs billing.
- [ ] **STU-009** `P2`: Add automated test verifying: The plan gate sends a free or planless account to /pricing and lets it reach /dashboard/billing. The Cerulea operator role passes every gate. No fixed test address and no test flag passes any gate.
- [ ] **STU-010** `P1`: Add automated test verifying: The entitlements route and the Gate component resolve features and limits per division on the server from the workspace tier and its add-ons. The operator role holds every feature.
- [ ] **STU-011** `P1`: Add automated test verifying: Public paths pass without sign in: authentication, pricing, the interface routes, framework assets, the icon set, the brand folder, the well-known folder, public documentation and robots.txt. The content security policy and the public path list admit the brand images and the icon files.
- [ ] **STU-012** `P1`: Add automated test verifying: The /explorer path on the main host sends the reader to the Cerulea Explorer application. Studio holds no second Explorer.

---

## [platform/apps/frontend/src/app/_studio/StudioEntryClient.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/app/_studio/StudioEntryClient.tsx)

**Requirements (9):**

- [ ] **STU-013** `P1`: After a division opens, Studio shows the project picker: the brand logo, a greeting, the projects of the division as cards with a status label of Live, Deploying, Draft or Failed, a type pill, an Open in Studio action, an updated date, a New Project tile and a New Project button.
- [ ] **STU-014** `P1`: With no project the picker shows two cards, dApp and Private Blockchain, without any tag that names an outside agreement mechanism. Each card opens the doors with its track preset.
- [ ] **STU-015** `P1`: New Project opens three doors. Describe it, Browse it and Start fresh.
- [ ] **STU-016** `P1`: Describe it takes plain language and proposes the track, the template and the outcome set, each with a reason. The proposal is produced by Cerulea Intelligence from the catalogue. The person confirms or adjusts.
- [ ] **STU-017** `P1`: Browse it is the template gallery with search, category pills, a two-column grid, an area filter, a network filter and a difficulty badge of Starter, Standard or Advanced. A compare mode selects two or three templates and shows them side by side with a module matrix.
- [ ] **STU-018** `P1`: Start fresh opens the smallest working template, already populated and already valid. No entry point begins from a blank canvas.
- [ ] **STU-019** `P1`: Studio derives the technical track from intent, shows it with its reason and lets the person override it. Government is always a private network, so the question never appears. Enterprise defaults to private with a visible option to publish selected records. Dapps defaults to the public-access chain with a private option.
- [ ] **STU-020** `P1`: The server refuses a track that the division forbids. A Government project never carries a decentralised application track, whatever door opened it.
- [ ] **STU-021** `P1`: A gated template, one of the eight held behind a sales conversation, shows its gate in the gallery and opens no project until the gate is lifted.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-013** `P1`: Add automated test verifying: After a division opens, Studio shows the project picker: the brand logo, a greeting, the projects of the division as cards with a status label of Live, Deploying, Draft or Failed, a type pill, an Open in Studio action, an updated date, a New Project tile and a New Project button.
- [ ] **STU-014** `P1`: Add automated test verifying: With no project the picker shows two cards, dApp and Private Blockchain, without any tag that names an outside agreement mechanism. Each card opens the doors with its track preset.
- [ ] **STU-015** `P1`: Add automated test verifying: New Project opens three doors. Describe it, Browse it and Start fresh.
- [ ] **STU-016** `P1`: Add automated test verifying: Describe it takes plain language and proposes the track, the template and the outcome set, each with a reason. The proposal is produced by Cerulea Intelligence from the catalogue. The person confirms or adjusts.
- [ ] **STU-017** `P1`: Add automated test verifying: Browse it is the template gallery with search, category pills, a two-column grid, an area filter, a network filter and a difficulty badge of Starter, Standard or Advanced. A compare mode selects two or three templates and shows them side by side with a module matrix.
- [ ] **STU-018** `P1`: Add automated test verifying: Start fresh opens the smallest working template, already populated and already valid. No entry point begins from a blank canvas.
- [ ] **STU-019** `P1`: Add automated test verifying: Studio derives the technical track from intent, shows it with its reason and lets the person override it. Government is always a private network, so the question never appears. Enterprise defaults to private with a visible option to publish selected records. Dapps defaults to the public-access chain with a private option.
- [ ] **STU-020** `P1`: Add automated test verifying: The server refuses a track that the division forbids. A Government project never carries a decentralised application track, whatever door opened it.
- [ ] **STU-021** `P1`: Add automated test verifying: A gated template, one of the eight held behind a sales conversation, shows its gate in the gallery and opens no project until the gate is lifted.

---

## [platform/apps/frontend/src/app/_studio/shell/StudioShell.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/app/_studio/shell/StudioShell.tsx)

**Requirements (12):**

- [ ] **STU-022** `P1`: The Studio frame sits below the 64 pixel masthead with a 220 pixel glass sidebar on the left and the step on the right. The sidebar carries My Projects, the label Project steps, the six steps with a Step N caption, the Smart Contracts entry and the account pill with My Profile, Dashboard and Sign Out.
- [ ] **STU-023** `P1`: The six steps carry the production names in the production order: 1 Foundation,
- [ ] **STU-024** `P1`: Foundation shows its phases as sub-steps in the sidebar: Choose type, Legacy check, Template and the details form. The label of the fourth phase carries no settings word. Choose type is hidden inside a division.
- [ ] **STU-025** `P1`: Any step is reachable by click. Future steps fade. Completion marks come from the build state. A saved project opens at the first unfinished area.
- [ ] **STU-026** `P1`: Once the six steps are marked complete the project opens as a workspace. The sidebar becomes direct navigation, a chip states that any area opens directly, and the readiness checklist shows what remains before deployment.
- [ ] **STU-027** `P1`: Each step loads lazily behind an error boundary with a Retry control. A crash in one step leaves the rest of the project view standing. The error names the step and the fix in plain words.
- [ ] **STU-028** `P1`: The left and right arrow keys move between steps. Each step dock carries Back and the primary action.
- [ ] **STU-029** `P1`: The autosave indicator sits at the bottom right and reads Saving, Saved or Save failed from the state of the Cerulea APIs write. Autosave debounces at 300 milliseconds and targets Cerulea APIs. Project state never lives in browser storage alone.
- [ ] **STU-031** `P1`: The slim bar above the step content holds the disclosure level switch and the language switch. The header shows the project name.
- [ ] **STU-032** `P1`: A plain sentence sits under every technical control, stating what the control does and what breaks without it. The permission matrix, the workflow editor, the logic editor and the interface panels carry these sentences too.
- [ ] **STU-033** `P1`: A first-visit guidance dialog explains each step. Every guidance text names six steps and follows the writing rules.
- [ ] **STU-034** `P1`: The Smart Contracts entry opens the execution substrate screen, which shows the three substrates, the choice held by the project and its reason, and the WebAssembly and Ethereum Virtual Machine artefacts of the project.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-022** `P1`: Add automated test verifying: The Studio frame sits below the 64 pixel masthead with a 220 pixel glass sidebar on the left and the step on the right. The sidebar carries My Projects, the label Project steps, the six steps with a Step N caption, the Smart Contracts entry and the account pill with My Profile, Dashboard and Sign Out.
- [ ] **STU-023** `P1`: Add automated test verifying: The six steps carry the production names in the production order: 1 Foundation,
- [ ] **STU-024** `P1`: Add automated test verifying: Foundation shows its phases as sub-steps in the sidebar: Choose type, Legacy check, Template and the details form. The label of the fourth phase carries no settings word. Choose type is hidden inside a division.
- [ ] **STU-025** `P1`: Add automated test verifying: Any step is reachable by click. Future steps fade. Completion marks come from the build state. A saved project opens at the first unfinished area.
- [ ] **STU-026** `P1`: Add automated test verifying: Once the six steps are marked complete the project opens as a workspace. The sidebar becomes direct navigation, a chip states that any area opens directly, and the readiness checklist shows what remains before deployment.
- [ ] **STU-027** `P1`: Add automated test verifying: Each step loads lazily behind an error boundary with a Retry control. A crash in one step leaves the rest of the project view standing. The error names the step and the fix in plain words.
- [ ] **STU-028** `P1`: Add automated test verifying: The left and right arrow keys move between steps. Each step dock carries Back and the primary action.
- [ ] **STU-029** `P1`: Add automated test verifying: The autosave indicator sits at the bottom right and reads Saving, Saved or Save failed from the state of the Cerulea APIs write. Autosave debounces at 300 milliseconds and targets Cerulea APIs. Project state never lives in browser storage alone.
- [ ] **STU-031** `P1`: Add automated test verifying: The slim bar above the step content holds the disclosure level switch and the language switch. The header shows the project name.
- [ ] **STU-032** `P1`: Add automated test verifying: A plain sentence sits under every technical control, stating what the control does and what breaks without it. The permission matrix, the workflow editor, the logic editor and the interface panels carry these sentences too.
- [ ] **STU-033** `P1`: Add automated test verifying: A first-visit guidance dialog explains each step. Every guidance text names six steps and follows the writing rules.
- [ ] **STU-034** `P1`: Add automated test verifying: The Smart Contracts entry opens the execution substrate screen, which shows the three substrates, the choice held by the project and its reason, and the WebAssembly and Ethereum Virtual Machine artefacts of the project.

---

## [platform/apps/frontend/src/app/_studio/shell/StepRegistry.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/app/_studio/shell/StepRegistry.tsx)

**Requirements (1):**

- [ ] **STU-030** `P1`: The step registry forces a screen map entry for every step, so Cerulea AI holds a description of every control on every step. A missing entry fails the type check.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-030** `P1`: Add automated test verifying: The step registry forces a screen map entry for every step, so Cerulea AI holds a description of every control on every step. A missing entry fails the type check.

---

## [platform/apps/frontend/src/components/studio/steps/step0.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/steps/step0.tsx)

**Requirements (8):**

- [ ] **STU-035** `P1`: The dApp and Private Blockchain cards open the step outside a division. Their copy names no wallet.
- [ ] **STU-036** `P1`: The Dapps visibility phase offers public and private cards with the plan each needs. The plan check reads the workspace subscription. A person without the plan is sent to billing.
- [ ] **STU-037** `P1`: The legacy check asks a private network project whether an existing system is connected or ported, with the two cards Connect and Full port.
- [ ] **STU-038** `P1`: The details form holds the project name of three characters or more, the slug that names the deployed address, the workspace select with a New workspace dialog for personal or team, and the description that feeds intent reconciliation.
- [ ] **STU-039** `P1`: Changing the template refills only untouched fields. Name and summary a person typed stay.
- [ ] **STU-040** `P1`: The network properties panel holds the block interval, the history retention and the validator count, each with a sentence stating what it does, a sentence stating what breaks without it, bounds and a fix when a value is out of bounds. Token, decimals, gas and agreement protocol fields never appear.
- [ ] **STU-041** `P1`: A read-only division badge shows the application. The application comes from the address.
- [ ] **STU-042** `P1`: Finishing Foundation creates the project through Cerulea APIs, writes the foundation into the build state, writes the Blueprint name and summary, and marks the step done.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-035** `P1`: Add automated test verifying: The dApp and Private Blockchain cards open the step outside a division. Their copy names no wallet.
- [ ] **STU-036** `P1`: Add automated test verifying: The Dapps visibility phase offers public and private cards with the plan each needs. The plan check reads the workspace subscription. A person without the plan is sent to billing.
- [ ] **STU-037** `P1`: Add automated test verifying: The legacy check asks a private network project whether an existing system is connected or ported, with the two cards Connect and Full port.
- [ ] **STU-038** `P1`: Add automated test verifying: The details form holds the project name of three characters or more, the slug that names the deployed address, the workspace select with a New workspace dialog for personal or team, and the description that feeds intent reconciliation.
- [ ] **STU-039** `P1`: Add automated test verifying: Changing the template refills only untouched fields. Name and summary a person typed stay.
- [ ] **STU-040** `P1`: Add automated test verifying: The network properties panel holds the block interval, the history retention and the validator count, each with a sentence stating what it does, a sentence stating what breaks without it, bounds and a fix when a value is out of bounds. Token, decimals, gas and agreement protocol fields never appear.
- [ ] **STU-041** `P1`: Add automated test verifying: A read-only division badge shows the application. The application comes from the address.
- [ ] **STU-042** `P1`: Add automated test verifying: Finishing Foundation creates the project through Cerulea APIs, writes the foundation into the build state, writes the Blueprint name and summary, and marks the step done.

---

## [platform/apps/frontend/src/components/studio/steps/step1.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/steps/step1.tsx)

**Requirements (15):**

- [ ] **STU-043** `P1`: The step is a full-bleed drag and drop module canvas with a dot grid, snapping at 20 pixels, zoom from 0.2 to 2, pan, a minimap and controls, a floating dock and a right inspector.
- [ ] **STU-044** `P1`: An outcome catalogue panel sits beside the canvas with search, an area filter and plain statements. Each statement resolves to a module bundle. Selecting an outcome installs every required module automatically.
- [ ] **STU-045** `P1`: Cerulea resolves the full dependency closure in the manner of a package manager, detects conflicts and cycles, and reports them in plain language. The conflict report offers a one-action fix for each fixable conflict.
- [ ] **STU-046** `P1`: Each module node carries the outcome that caused its presence, a plain sentence on what the module contributes, and a statement of what stops working after removal. The inspector and the tooltip show the three sentences.
- [ ] **STU-047** `P1`: Four link types are drawn distinctly. Requires is derived and fixed, a solid line that no person creates or deletes. Feeds is derived where unambiguous and chosen through a guided picker otherwise, an arrow. Triggers is always chosen from a picker listing only valid pairs, a dashed arrow. Governs is derived from the permission matrix, a dotted line.
- [ ] **STU-048** `P1`: Drag to connect between two module handles offers only valid feeds and triggers pairs.
- [ ] **STU-049** `P1`: A person adds one module directly through the search spotlight. The module lands at the viewport centre with its dependency closure.
- [ ] **STU-050** `P1`: Removing a module asks first and names every dependant that stops working.
- [ ] **STU-051** `P1`: The inspector shows the module parameters from the module schema, with no raw text editor. Parameters save through the build state.
- [ ] **STU-052** `P1`: Undo and redo cover add, remove, connect, parameter and edge edits, hold fifty states and answer the usual keyboard shortcuts. Clear canvas asks first.
- [ ] **STU-053** `P1`: The canvas seeds from the build state module ids. A new project arrives populated from its template or its outcomes.
- [ ] **STU-054** `P1`: Cerulea AI places, removes and connects modules on the canvas through typed actions.
- [ ] **STU-055** `P1`: A read-back summary states what the system already delivers and what the Blueprint holds. Composition installs the entity presets of the chosen modules as Blueprint types and collections.
- [ ] **STU-056** `P1`: One outcome exists per bridge target network. Choosing it installs the bridge module for that network.
- [ ] **STU-057** `P1`: Autosave writes the canvas, the outcomes and the module ids into the build state and the Blueprint with a debounce. The step counts as done once a part is installed. Next stays enabled.

### Test file: [platform/apps/frontend/src/__tests__/blp023-roundtrip.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/__tests__/blp023-roundtrip.test.ts)

- [ ] **STU-043** `P1`: Verify in test: The step is a full-bleed drag and drop module canvas with a dot grid, snapping at 20 pixels, zoom from 0.2 to 2, pan, a minimap and controls, a floating dock and a right inspector.
- [ ] **STU-044** `P1`: Verify in test: An outcome catalogue panel sits beside the canvas with search, an area filter and plain statements. Each statement resolves to a module bundle. Selecting an outcome installs every required module automatically.
- [ ] **STU-045** `P1`: Verify in test: Cerulea resolves the full dependency closure in the manner of a package manager, detects conflicts and cycles, and reports them in plain language. The conflict report offers a one-action fix for each fixable conflict.
- [ ] **STU-046** `P1`: Verify in test: Each module node carries the outcome that caused its presence, a plain sentence on what the module contributes, and a statement of what stops working after removal. The inspector and the tooltip show the three sentences.
- [ ] **STU-047** `P1`: Verify in test: Four link types are drawn distinctly. Requires is derived and fixed, a solid line that no person creates or deletes. Feeds is derived where unambiguous and chosen through a guided picker otherwise, an arrow. Triggers is always chosen from a picker listing only valid pairs, a dashed arrow. Governs is derived from the permission matrix, a dotted line.
- [ ] **STU-048** `P1`: Verify in test: Drag to connect between two module handles offers only valid feeds and triggers pairs.
- [ ] **STU-049** `P1`: Verify in test: A person adds one module directly through the search spotlight. The module lands at the viewport centre with its dependency closure.
- [ ] **STU-050** `P1`: Verify in test: Removing a module asks first and names every dependant that stops working.
- [ ] **STU-051** `P1`: Verify in test: The inspector shows the module parameters from the module schema, with no raw text editor. Parameters save through the build state.
- [ ] **STU-052** `P1`: Verify in test: Undo and redo cover add, remove, connect, parameter and edge edits, hold fifty states and answer the usual keyboard shortcuts. Clear canvas asks first.
- [ ] **STU-053** `P1`: Verify in test: The canvas seeds from the build state module ids. A new project arrives populated from its template or its outcomes.
- [ ] **STU-054** `P1`: Verify in test: Cerulea AI places, removes and connects modules on the canvas through typed actions.
- [ ] **STU-055** `P1`: Verify in test: A read-back summary states what the system already delivers and what the Blueprint holds. Composition installs the entity presets of the chosen modules as Blueprint types and collections.
- [ ] **STU-056** `P1`: Verify in test: One outcome exists per bridge target network. Choosing it installs the bridge module for that network.
- [ ] **STU-057** `P1`: Verify in test: Autosave writes the canvas, the outcomes and the module ids into the build state and the Blueprint with a debounce. The step counts as done once a part is installed. Next stays enabled.

### Test file: [platform/apps/frontend/src/__tests__/blp023-canvas-engine.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/__tests__/blp023-canvas-engine.test.ts)

- [ ] **STU-043** `P1`: Verify in test: The step is a full-bleed drag and drop module canvas with a dot grid, snapping at 20 pixels, zoom from 0.2 to 2, pan, a minimap and controls, a floating dock and a right inspector.
- [ ] **STU-044** `P1`: Verify in test: An outcome catalogue panel sits beside the canvas with search, an area filter and plain statements. Each statement resolves to a module bundle. Selecting an outcome installs every required module automatically.
- [ ] **STU-045** `P1`: Verify in test: Cerulea resolves the full dependency closure in the manner of a package manager, detects conflicts and cycles, and reports them in plain language. The conflict report offers a one-action fix for each fixable conflict.
- [ ] **STU-046** `P1`: Verify in test: Each module node carries the outcome that caused its presence, a plain sentence on what the module contributes, and a statement of what stops working after removal. The inspector and the tooltip show the three sentences.
- [ ] **STU-047** `P1`: Verify in test: Four link types are drawn distinctly. Requires is derived and fixed, a solid line that no person creates or deletes. Feeds is derived where unambiguous and chosen through a guided picker otherwise, an arrow. Triggers is always chosen from a picker listing only valid pairs, a dashed arrow. Governs is derived from the permission matrix, a dotted line.
- [ ] **STU-048** `P1`: Verify in test: Drag to connect between two module handles offers only valid feeds and triggers pairs.
- [ ] **STU-049** `P1`: Verify in test: A person adds one module directly through the search spotlight. The module lands at the viewport centre with its dependency closure.
- [ ] **STU-050** `P1`: Verify in test: Removing a module asks first and names every dependant that stops working.
- [ ] **STU-051** `P1`: Verify in test: The inspector shows the module parameters from the module schema, with no raw text editor. Parameters save through the build state.
- [ ] **STU-052** `P1`: Verify in test: Undo and redo cover add, remove, connect, parameter and edge edits, hold fifty states and answer the usual keyboard shortcuts. Clear canvas asks first.
- [ ] **STU-053** `P1`: Verify in test: The canvas seeds from the build state module ids. A new project arrives populated from its template or its outcomes.
- [ ] **STU-054** `P1`: Verify in test: Cerulea AI places, removes and connects modules on the canvas through typed actions.
- [ ] **STU-055** `P1`: Verify in test: A read-back summary states what the system already delivers and what the Blueprint holds. Composition installs the entity presets of the chosen modules as Blueprint types and collections.
- [ ] **STU-056** `P1`: Verify in test: One outcome exists per bridge target network. Choosing it installs the bridge module for that network.
- [ ] **STU-057** `P1`: Verify in test: Autosave writes the canvas, the outcomes and the module ids into the build state and the Blueprint with a debounce. The step counts as done once a part is installed. Next stays enabled.

---

## [platform/apps/frontend/src/components/studio/steps/step2.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/steps/step2.tsx)

**Requirements (17):**

- [ ] **AMF-007** `P1`: Studio shows the derived reads and writes beside every action in the Data schema step, as chips a person reads without editing.
- [ ] **STU-058** `P1`: The step shows the production tabs Data Model, Access & Roles, Logic and API Schema, plus Workflows as a fifth tab, over a dot grid, with the module and entity sidebar that groups collections by the module that brought them.
- [ ] **STU-059** `P1`: The entity catalogue dialog adds a preset as a Blueprint collection. Add custom entity creates a collection carrying privacy class, retention and purpose from the start. A core entity a module needs cannot be deleted. Any collection can be renamed with its references updated.
- [ ] **STU-060** `P1`: The field grid shows name, kind, storage, constraints, default, label, unit and option list. Kinds are the thirteen Blueprint kinds with exact decimals and typed references. Unique writes a Blueprint index. Private writes the encrypted class. An option list writes a named enumeration type.
- [ ] **STU-061** `P1`: Composition infers indexes and encryption from field names the way production did, and writes them into the Blueprint.
- [ ] **STU-062** `P1`: The four privacy classes are offered per collection: open, hash only, encrypted payload and external payload. Each carries its plain sentence.
- [ ] **STU-063** `P1`: The permission matrix shows Blueprint roles against collections with four capabilities and field and row limits, drawn with the production role pills. A person adds a role by name.
- [ ] **STU-064** `P1`: The exposure panel shows, per entity, the privacy class and the endpoint visibility of the generated surface, as switches with no sentence that names gas.
- [ ] **STU-065** `P1`: Rules and actions are typed Blueprint entries edited through the production When, Then, Why dialog. A failed rule returns the plain sentence the person wrote.
- [ ] **STU-066** `P1`: The recommended triggers catalogue offers rules per module. Every entry follows the naming rule and copies into the Blueprint.
- [ ] **STU-067** `P1`: The Logic area offers Rules and Visual modes. No script mode and no code editor exists anywhere in Studio.
- [ ] **STU-068** `P1`: The logic canvas draws Blueprint rules, actions and triggers as blocks with ports and smooth edges. Every palette block maps to a Blueprint primitive. The palette reads the 52 logic blocks. A cycle check refuses a loop. Edge fields are label, condition, retries, timeout and on error. Block properties are typed fields and the formula bar. Every drawing persists as Blueprint entries.
- [ ] **STU-069** `P1`: The relationship canvas is mounted in Data schema. Each edge writes a reference field with cardinality of one to one, one to many or many to many, and the cascade rule.
- [ ] **STU-070** `P1`: The workflow canvas draws states, guarded transitions, timers and deadlines on the flow canvas and reports unreachable and dead-end states.
- [ ] **STU-071** `P1`: The formula bar offers typed formulas with live checking and completion.
- [ ] **STU-072** `P1`: Every action shows its derived reads and writes as chips and its transaction class as a select whose four options each carry their meaning.
- [ ] **STU-073** `P1`: Autosave writes the model into the Blueprint with a debounce. The step counts as done once a collection and a permission exist.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **AMF-007** `P1`: Add automated test verifying: Studio shows the derived reads and writes beside every action in the Data schema step, as chips a person reads without editing.
- [ ] **STU-058** `P1`: Add automated test verifying: The step shows the production tabs Data Model, Access & Roles, Logic and API Schema, plus Workflows as a fifth tab, over a dot grid, with the module and entity sidebar that groups collections by the module that brought them.
- [ ] **STU-059** `P1`: Add automated test verifying: The entity catalogue dialog adds a preset as a Blueprint collection. Add custom entity creates a collection carrying privacy class, retention and purpose from the start. A core entity a module needs cannot be deleted. Any collection can be renamed with its references updated.
- [ ] **STU-060** `P1`: Add automated test verifying: The field grid shows name, kind, storage, constraints, default, label, unit and option list. Kinds are the thirteen Blueprint kinds with exact decimals and typed references. Unique writes a Blueprint index. Private writes the encrypted class. An option list writes a named enumeration type.
- [ ] **STU-061** `P1`: Add automated test verifying: Composition infers indexes and encryption from field names the way production did, and writes them into the Blueprint.
- [ ] **STU-062** `P1`: Add automated test verifying: The four privacy classes are offered per collection: open, hash only, encrypted payload and external payload. Each carries its plain sentence.
- [ ] **STU-063** `P1`: Add automated test verifying: The permission matrix shows Blueprint roles against collections with four capabilities and field and row limits, drawn with the production role pills. A person adds a role by name.
- [ ] **STU-064** `P1`: Add automated test verifying: The exposure panel shows, per entity, the privacy class and the endpoint visibility of the generated surface, as switches with no sentence that names gas.
- [ ] **STU-065** `P1`: Add automated test verifying: Rules and actions are typed Blueprint entries edited through the production When, Then, Why dialog. A failed rule returns the plain sentence the person wrote.
- [ ] **STU-066** `P1`: Add automated test verifying: The recommended triggers catalogue offers rules per module. Every entry follows the naming rule and copies into the Blueprint.
- [ ] **STU-067** `P1`: Add automated test verifying: The Logic area offers Rules and Visual modes. No script mode and no code editor exists anywhere in Studio.
- [ ] **STU-068** `P1`: Add automated test verifying: The logic canvas draws Blueprint rules, actions and triggers as blocks with ports and smooth edges. Every palette block maps to a Blueprint primitive. The palette reads the 52 logic blocks. A cycle check refuses a loop. Edge fields are label, condition, retries, timeout and on error. Block properties are typed fields and the formula bar. Every drawing persists as Blueprint entries.
- [ ] **STU-069** `P1`: Add automated test verifying: The relationship canvas is mounted in Data schema. Each edge writes a reference field with cardinality of one to one, one to many or many to many, and the cascade rule.
- [ ] **STU-070** `P1`: Add automated test verifying: The workflow canvas draws states, guarded transitions, timers and deadlines on the flow canvas and reports unreachable and dead-end states.
- [ ] **STU-071** `P1`: Add automated test verifying: The formula bar offers typed formulas with live checking and completion.
- [ ] **STU-072** `P1`: Add automated test verifying: Every action shows its derived reads and writes as chips and its transaction class as a select whose four options each carry their meaning.
- [ ] **STU-073** `P1`: Add automated test verifying: Autosave writes the model into the Blueprint with a debounce. The step counts as done once a collection and a permission exist.

---

## [platform/apps/frontend/src/components/studio/steps/step3.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/steps/step3.tsx)

**Requirements (9):**

- [ ] **STU-074** `P1`: The step keeps the production slot and name and offers the tabs Revenue, Payments, Compliance, and Governance and policies.
- [ ] **STU-075** `P1`: The no token state is fixed. No control enables a token, gas, staking, slashing, a treasury wallet, a fee split or a wallet address.
- [ ] **STU-076** `P1`: Revenue holds the billing model, the currency from fiat currencies alone, the trial, the metering and the tiers of the application a builder charges its own customers for.
- [ ] **STU-077** `P2`: Payments holds the fiat payment provider and the checkout choice. Credentials are held by Cerulea APIs and never by the browser.
- [ ] **STU-078** `P1`: Compliance holds the identity check provider and level, region blocking, data consent and legal links. Every control is wired to state and saves through Cerulea APIs.
- [ ] **STU-079** `P1`: Governance and policies asks the five plain-language questions, shows three to five valid profiles with their consequences, states the fixed limits, shows what recedes as a goal moves, and writes the chosen profile into the Blueprint governance section.
- [ ] **STU-080** `P1`: The governance panel shows the four class thresholds of 51, 67, 80 and 90 percent, the voting period, the quorum per class and the constitutional delay, each as a consequence of the chosen profile.
- [ ] **STU-081** `P1`: The Government posture panel shows what Cerulea for Government holds as standard and writes multi-organisation governance and the retention defaults into the Blueprint.
- [ ] **STU-082** `P1`: Autosave writes the answers and the profile into the build state and the Blueprint. The help dialog names no outside fee standard and no token.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-074** `P1`: Add automated test verifying: The step keeps the production slot and name and offers the tabs Revenue, Payments, Compliance, and Governance and policies.
- [ ] **STU-075** `P1`: Add automated test verifying: The no token state is fixed. No control enables a token, gas, staking, slashing, a treasury wallet, a fee split or a wallet address.
- [ ] **STU-076** `P1`: Add automated test verifying: Revenue holds the billing model, the currency from fiat currencies alone, the trial, the metering and the tiers of the application a builder charges its own customers for.
- [ ] **STU-077** `P2`: Add automated test verifying: Payments holds the fiat payment provider and the checkout choice. Credentials are held by Cerulea APIs and never by the browser.
- [ ] **STU-078** `P1`: Add automated test verifying: Compliance holds the identity check provider and level, region blocking, data consent and legal links. Every control is wired to state and saves through Cerulea APIs.
- [ ] **STU-079** `P1`: Add automated test verifying: Governance and policies asks the five plain-language questions, shows three to five valid profiles with their consequences, states the fixed limits, shows what recedes as a goal moves, and writes the chosen profile into the Blueprint governance section.
- [ ] **STU-080** `P1`: Add automated test verifying: The governance panel shows the four class thresholds of 51, 67, 80 and 90 percent, the voting period, the quorum per class and the constitutional delay, each as a consequence of the chosen profile.
- [ ] **STU-081** `P1`: Add automated test verifying: The Government posture panel shows what Cerulea for Government holds as standard and writes multi-organisation governance and the retention defaults into the Blueprint.
- [ ] **STU-082** `P1`: Add automated test verifying: Autosave writes the answers and the profile into the build state and the Blueprint. The help dialog names no outside fee standard and no token.

---

## [platform/apps/frontend/src/components/studio/steps/step4.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/steps/step4.tsx)

**Requirements (6):**

- [ ] **STU-083** `P1`: The step shows three panes: the seven categories with counts, the provider list and the credential form. The categories are Payments, Auth, Communication, Storage, Data, Analytics and Webhooks.
- [ ] **STU-084** `P1`: The provider catalogue holds the 45 providers of appendix D, served through Cerulea APIs as recipe choices. Providers that centre on a wallet are withheld. Customer-specific providers live in the customer seed.
- [ ] **STU-085** `P1`: Provider logos ship with Studio. No runtime fetch reaches an outside icon host.
- [ ] **STU-086** `P1`: Each provider offers enable, a test or live environment and credentials. Credential formats are checked on entry. Credentials are held by Cerulea APIs and never written into the Blueprint or browser storage.
- [ ] **STU-087** `P1`: Test connection runs the local driver in local mode and the live driver in live mode, through one route whose field names match the form.
- [ ] **STU-088** `P1`: Saving writes the Integrations section of the Blueprint. The guide dialog and the documentation link open real targets.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-083** `P1`: Add automated test verifying: The step shows three panes: the seven categories with counts, the provider list and the credential form. The categories are Payments, Auth, Communication, Storage, Data, Analytics and Webhooks.
- [ ] **STU-084** `P1`: Add automated test verifying: The provider catalogue holds the 45 providers of appendix D, served through Cerulea APIs as recipe choices. Providers that centre on a wallet are withheld. Customer-specific providers live in the customer seed.
- [ ] **STU-085** `P1`: Add automated test verifying: Provider logos ship with Studio. No runtime fetch reaches an outside icon host.
- [ ] **STU-086** `P1`: Add automated test verifying: Each provider offers enable, a test or live environment and credentials. Credential formats are checked on entry. Credentials are held by Cerulea APIs and never written into the Blueprint or browser storage.
- [ ] **STU-087** `P1`: Add automated test verifying: Test connection runs the local driver in local mode and the live driver in live mode, through one route whose field names match the form.
- [ ] **STU-088** `P1`: Add automated test verifying: Saving writes the Integrations section of the Blueprint. The guide dialog and the documentation link open real targets.

---

## [platform/apps/frontend/src/components/studio/steps/step5.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/steps/step5.tsx)

**Requirements (10):**

- [ ] **STU-089** `P1`: On entry Cerulea generates, for every collection, a list screen, a detail screen, a create form and an edit form, and an approval screen for every workflow that requires one. Every screen respects the permission matrix. A form a role cannot reach is dropped.
- [ ] **STU-090** `P1`: The builder is the production drag and drop surface over the generated application: a palette listing the engine component set, generated pages that can be added and renamed, a droppable twelve column grid with a drag handle and an inspector with properties per component type and a delete control.
- [ ] **STU-091** `P1`: The binding picker inside the inspector offers only bindings the current screen role may legally access. An invalid binding is never presented. No free text reference exists.
- [ ] **STU-092** `P1`: Theme tokens for colour, type scale and spacing are editable and apply across every screen. Responsive breakpoints offer per-breakpoint overrides for layout, visibility and sizing. Conditional visibility rules by role, workflow state and data value are authored in the builder.
- [ ] **STU-093** `P1`: Role-aware preview renders the application as any role in the model with real permission resolution, at a chosen width and in light or dark mode.
- [ ] **STU-094** `P1`: The accessibility report checks contrast, focus order, labelling, keyboard reach and target size against the Web Content Accessibility Guidelines version 2.2 level AA, and the publication gate blocks deployment on failure.
- [ ] **STU-095** `P1`: The translation panel shows the extraction coverage and the translation file generated beside the application.
- [ ] **STU-096** `P1`: The endpoints panel lists every generated endpoint of the project with its visibility.
- [ ] **STU-097** `P1`: Every edit saves the Views section of the Blueprint through Cerulea APIs, round- trips on reload and marks the interface as authored. The step counts as done after a saved edit or an explicit check.
- [ ] **STU-098** `P1`: A conflict rule control lets the author declare how offline capture resolves a conflict per form.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-089** `P1`: Add automated test verifying: On entry Cerulea generates, for every collection, a list screen, a detail screen, a create form and an edit form, and an approval screen for every workflow that requires one. Every screen respects the permission matrix. A form a role cannot reach is dropped.
- [ ] **STU-090** `P1`: Add automated test verifying: The builder is the production drag and drop surface over the generated application: a palette listing the engine component set, generated pages that can be added and renamed, a droppable twelve column grid with a drag handle and an inspector with properties per component type and a delete control.
- [ ] **STU-091** `P1`: Add automated test verifying: The binding picker inside the inspector offers only bindings the current screen role may legally access. An invalid binding is never presented. No free text reference exists.
- [ ] **STU-092** `P1`: Add automated test verifying: Theme tokens for colour, type scale and spacing are editable and apply across every screen. Responsive breakpoints offer per-breakpoint overrides for layout, visibility and sizing. Conditional visibility rules by role, workflow state and data value are authored in the builder.
- [ ] **STU-093** `P1`: Add automated test verifying: Role-aware preview renders the application as any role in the model with real permission resolution, at a chosen width and in light or dark mode.
- [ ] **STU-094** `P1`: Add automated test verifying: The accessibility report checks contrast, focus order, labelling, keyboard reach and target size against the Web Content Accessibility Guidelines version 2.2 level AA, and the publication gate blocks deployment on failure.
- [ ] **STU-095** `P1`: Add automated test verifying: The translation panel shows the extraction coverage and the translation file generated beside the application.
- [ ] **STU-096** `P1`: Add automated test verifying: The endpoints panel lists every generated endpoint of the project with its visibility.
- [ ] **STU-097** `P1`: Add automated test verifying: Every edit saves the Views section of the Blueprint through Cerulea APIs, round- trips on reload and marks the interface as authored. The step counts as done after a saved edit or an explicit check.
- [ ] **STU-098** `P1`: Add automated test verifying: A conflict rule control lets the author declare how offline capture resolves a conflict per form.

---

## [platform/apps/frontend/src/components/studio/steps/step6.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/steps/step6.tsx)

**Requirements (8):**

- [ ] **STU-099** `P1`: The verify part shows the production console layout: the summary, the terminal window, the metrics strip, the pre-deployment list and the floating deploy dock.
- [ ] **STU-100** `P1`: The readiness checklist lists every item that remains before deployment from the compiler report and the unfinished steps, offers Check again, and reads Nothing blocks deployment when empty.
- [ ] **STU-101** `P1`: Validation names the fix for every fault and offers to apply it. Twenty-five fault codes carry a one-action fix.
- [ ] **STU-102** `P1`: Simulation sends generated transactions to the Blockchain, measures the blocks they land in and reports measured figures: blocks, sent, included, rate and the threshold held per class. Every figure comes from those blocks.
- [ ] **STU-103** `P1`: The Deployment Manifest shows inside the step after simulation and before deployment, and again in the workspace view.
- [ ] **STU-104** `P1`: Deploy Now starts a real deployment through Cerulea APIs with the content address of the Blueprint, polls every two seconds and shows the seven stages as they report. The terminal shows real log lines only. The metrics strip shows measured figures only and stays hidden until one exists.
- [ ] **STU-105** `P1`: The failure panel shows a real failure with its stage, its reason and a control that asks Cerulea AI to explain and fix it. The success state names the live address.
- [ ] **STU-106** `P1`: The duration shown for a deployment is the measured duration of that deployment.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-099** `P1`: Add automated test verifying: The verify part shows the production console layout: the summary, the terminal window, the metrics strip, the pre-deployment list and the floating deploy dock.
- [ ] **STU-100** `P1`: Add automated test verifying: The readiness checklist lists every item that remains before deployment from the compiler report and the unfinished steps, offers Check again, and reads Nothing blocks deployment when empty.
- [ ] **STU-101** `P1`: Add automated test verifying: Validation names the fix for every fault and offers to apply it. Twenty-five fault codes carry a one-action fix.
- [ ] **STU-102** `P1`: Add automated test verifying: Simulation sends generated transactions to the Blockchain, measures the blocks they land in and reports measured figures: blocks, sent, included, rate and the threshold held per class. Every figure comes from those blocks.
- [ ] **STU-103** `P1`: Add automated test verifying: The Deployment Manifest shows inside the step after simulation and before deployment, and again in the workspace view.
- [ ] **STU-104** `P1`: Add automated test verifying: Deploy Now starts a real deployment through Cerulea APIs with the content address of the Blueprint, polls every two seconds and shows the seven stages as they report. The terminal shows real log lines only. The metrics strip shows measured figures only and stays hidden until one exists.
- [ ] **STU-105** `P1`: Add automated test verifying: The failure panel shows a real failure with its stage, its reason and a control that asks Cerulea AI to explain and fix it. The success state names the live address.
- [ ] **STU-106** `P1`: Add automated test verifying: The duration shown for a deployment is the measured duration of that deployment.

---

## [platform/apps/frontend/src/components/studio/DeploymentManifestViewer.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/DeploymentManifestViewer.tsx)

**Requirements (18):**

- [ ] **AMF-008** `P1`: The Deployment Manifest lists the reads, writes and class of every action in its Actions group.
- [ ] **STU-107** `P1`: The manifest offers three views over one dataset. Summary with counts and headline figures. Atomic with every item fully expanded, grouped and searchable. Comparison against the previous deployment by default, or any chosen version, showing additions, removals and changes.
- [ ] **STU-108** `P1`: The Data group lists every collection, field, type, required status, default, validation, storage class, privacy class, index and relationship.
- [ ] **STU-109** `P1`: The Actions group lists parameters, preconditions, effects, emitted events, permitted roles, class and threshold.
- [ ] **STU-110** `P1`: The Workflows group lists states, transitions, guards, timers and deadlines.
- [ ] **STU-111** `P1`: The Rules group lists every invariant and precondition as a plain sentence beside its formal form.
- [ ] **STU-112** `P1`: The Permissions group enumerates the full grid of every role against every collection and action with field and row qualifications.
- [ ] **STU-113** `P1`: The Interfaces group lists every screen, its bound data, its actions and the roles that reach it.
- [ ] **STU-114** `P1`: The Integration group lists every endpoint with method, path, parameters, response and visibility, and every webhook by name.
- [ ] **STU-115** `P1`: The Chain group lists the real consensus profile with its consequences, the validator list, the class table, governance and the upgrade authority.
- [ ] **STU-116** `P1`: The Infrastructure group reads the target, node count, storage, domains, certificates and backup schedule from the deployment record. No fixed default appears.
- [ ] **STU-117** `P1`: The Security group lists encryption per collection, the real key custody, the authentication requirements, retention, residency and audit scope.
- [ ] **STU-118** `P1`: The Modules group lists every installed catalogue module, the outcome that caused it and every link with its type.
- [ ] **STU-119** `P1`: The Cost group shows the monthly or one-time figure by tier, add-ons, storage and node count from the priced catalogue. Where no figure exists the group reads No figure yet.
- [ ] **STU-120** `P1`: Intent reconciliation checks the manifest against the plain-language goal stated at the start through Cerulea Intelligence and reports what looks absent with a specific flag.
- [ ] **STU-121** `P1`: Gap detection reports recommended modules left uninstalled with the reason each is recommended, read from the recommendation lists of the catalogue.
- [ ] **STU-122** `P1`: Every manifest line links to the exact screen and the exact item that produces the line.
- [ ] **STU-123** `P1`: The manifest exports as a Word document in the house format together with its data file. The export serves as the specification handed to auditors, procurement reviewers and internal approvers.

### Test file: [platform/apps/frontend/src/__tests__/amf008-deployment-manifest.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/__tests__/amf008-deployment-manifest.test.ts)

- [ ] **AMF-008** `P1`: Verify in test: The Deployment Manifest lists the reads, writes and class of every action in its Actions group.
- [ ] **STU-107** `P1`: Verify in test: The manifest offers three views over one dataset. Summary with counts and headline figures. Atomic with every item fully expanded, grouped and searchable. Comparison against the previous deployment by default, or any chosen version, showing additions, removals and changes.
- [ ] **STU-108** `P1`: Verify in test: The Data group lists every collection, field, type, required status, default, validation, storage class, privacy class, index and relationship.
- [ ] **STU-109** `P1`: Verify in test: The Actions group lists parameters, preconditions, effects, emitted events, permitted roles, class and threshold.
- [ ] **STU-110** `P1`: Verify in test: The Workflows group lists states, transitions, guards, timers and deadlines.
- [ ] **STU-111** `P1`: Verify in test: The Rules group lists every invariant and precondition as a plain sentence beside its formal form.
- [ ] **STU-112** `P1`: Verify in test: The Permissions group enumerates the full grid of every role against every collection and action with field and row qualifications.
- [ ] **STU-113** `P1`: Verify in test: The Interfaces group lists every screen, its bound data, its actions and the roles that reach it.
- [ ] **STU-114** `P1`: Verify in test: The Integration group lists every endpoint with method, path, parameters, response and visibility, and every webhook by name.
- [ ] **STU-115** `P1`: Verify in test: The Chain group lists the real consensus profile with its consequences, the validator list, the class table, governance and the upgrade authority.
- [ ] **STU-116** `P1`: Verify in test: The Infrastructure group reads the target, node count, storage, domains, certificates and backup schedule from the deployment record. No fixed default appears.
- [ ] **STU-117** `P1`: Verify in test: The Security group lists encryption per collection, the real key custody, the authentication requirements, retention, residency and audit scope.
- [ ] **STU-118** `P1`: Verify in test: The Modules group lists every installed catalogue module, the outcome that caused it and every link with its type.
- [ ] **STU-119** `P1`: Verify in test: The Cost group shows the monthly or one-time figure by tier, add-ons, storage and node count from the priced catalogue. Where no figure exists the group reads No figure yet.
- [ ] **STU-120** `P1`: Verify in test: Intent reconciliation checks the manifest against the plain-language goal stated at the start through Cerulea Intelligence and reports what looks absent with a specific flag.
- [ ] **STU-121** `P1`: Verify in test: Gap detection reports recommended modules left uninstalled with the reason each is recommended, read from the recommendation lists of the catalogue.
- [ ] **STU-122** `P1`: Verify in test: Every manifest line links to the exact screen and the exact item that produces the line.
- [ ] **STU-123** `P1`: Verify in test: The manifest exports as a Word document in the house format together with its data file. The export serves as the specification handed to auditors, procurement reviewers and internal approvers.

---

## [platform/apps/frontend/src/components/studio/BlueprintDocumentEditor.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/studio/BlueprintDocumentEditor.tsx)

**Requirements (6):**

- [ ] **STU-124** `P1`: Four levels sit above the Blueprint. 1 Template with plain questions then deploy. 2 Outcomes with the outcome selection and the module map. 3 Designer with the entity editor, the permission matrix, the workflow canvas and the formula bar. 4 Blueprint with the typed document itself.
- [ ] **STU-125** `P1`: Template opens Foundation and Deploy & UI. Outcomes opens every step except Data schema. Designer opens every step. Blueprint opens every step and the typed document view under a name distinct from step 2.
- [ ] **STU-126** `P1`: Enterprise and Government projects open at Designer. A Dapps project from a template opens at Template, otherwise at Outcomes. The level lives in the build state through Cerulea APIs.
- [ ] **STU-127** `P1`: Level 1 asks the plain questions read from the posture of the chosen template and sends the person to Deploy once the system is built. No structure is shown.
- [ ] **STU-128** `P1`: Level 4 edits the Blueprint text against the schema, reports faults per place and refuses a save that fails the schema.
- [ ] **STU-129** `P1`: Every level writes the same Blueprint. A change at level three appears correctly at level two. The level switch states that moving between levels changes nothing in the system.

### Test file: [platform/apps/frontend/src/__tests__/blp023-roundtrip.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/__tests__/blp023-roundtrip.test.ts)

- [ ] **STU-124** `P1`: Verify in test: Four levels sit above the Blueprint. 1 Template with plain questions then deploy. 2 Outcomes with the outcome selection and the module map. 3 Designer with the entity editor, the permission matrix, the workflow canvas and the formula bar. 4 Blueprint with the typed document itself.
- [ ] **STU-125** `P1`: Verify in test: Template opens Foundation and Deploy & UI. Outcomes opens every step except Data schema. Designer opens every step. Blueprint opens every step and the typed document view under a name distinct from step 2.
- [ ] **STU-126** `P1`: Verify in test: Enterprise and Government projects open at Designer. A Dapps project from a template opens at Template, otherwise at Outcomes. The level lives in the build state through Cerulea APIs.
- [ ] **STU-127** `P1`: Verify in test: Level 1 asks the plain questions read from the posture of the chosen template and sends the person to Deploy once the system is built. No structure is shown.
- [ ] **STU-128** `P1`: Verify in test: Level 4 edits the Blueprint text against the schema, reports faults per place and refuses a save that fails the schema.
- [ ] **STU-129** `P1`: Verify in test: Every level writes the same Blueprint. A change at level three appears correctly at level two. The level switch states that moving between levels changes nothing in the system.

---

## [platform/apps/frontend/src/app/dashboard/layout.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/app/dashboard/layout.tsx)

**Requirements (2):**

- [ ] **STU-130** `P1`: The dashboard frame is the production glass sidebar of 248 pixels, collapsing to 68, with the top accent gradient, the dot grid, the brand logo, the grouped navigation under PLATFORM, INFRASTRUCTURE, DEVELOP, MANAGE and ACCOUNT, an accent colour per item, the gradient New Project card and the footer with initials, first name and the real plan chip.
- [ ] **STU-131** `P1`: The navigation holds Overview, Projects, Networks, Nodes, Keys & Access, Governance, Smart Contracts, Audit Logs, State Snapshots, Integrations, Billing and Settings. Every page title matches its navigation label.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-130** `P1`: Add automated test verifying: The dashboard frame is the production glass sidebar of 248 pixels, collapsing to 68, with the top accent gradient, the dot grid, the brand logo, the grouped navigation under PLATFORM, INFRASTRUCTURE, DEVELOP, MANAGE and ACCOUNT, an accent colour per item, the gradient New Project card and the footer with initials, first name and the real plan chip.
- [ ] **STU-131** `P1`: Add automated test verifying: The navigation holds Overview, Projects, Networks, Nodes, Keys & Access, Governance, Smart Contracts, Audit Logs, State Snapshots, Integrations, Billing and Settings. Every page title matches its navigation label.

---

## [platform/apps/frontend/src/app/dashboard/page.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/app/dashboard/page.tsx)

**Requirements (13):**

- [ ] **STU-132** `P1`: Overview shows the time-of-day greeting, the long date, the real plan chip, the New Project button, five stat cards with measured values for Projects, Live, Drafts, Chains and requests, the project table with search, type chip, status chip, Open in Studio in the division address and a close action, the Quick Access panel, Recent Activity from the audit record, and Platform Health from node and driver readings. The attention list names a fix beside each open item.
- [ ] **STU-133** `P1`: Projects shows the WORKSPACE overline, the filter bar with search, Type and Status and the count, the table with Project, Type, Status, Updated, Open and Close, the readiness column, and the production empty state. Close keeps every version readable.
- [ ] **STU-134** `P1`: Networks shows the FLEET MANAGEMENT header, Deploy New Network, the four cards Live Networks, Total Networks, Combined rate and Consensus Health with measured values, the deployed networks table with height, rate, consensus, last block and region per row, and a View action that opens the Explorer of that deployment.
- [ ] **STU-135** `P1`: Nodes shows the four cards Total Nodes, Active, Down or Degraded and Fault Tolerance from real node and validator states, the roster with resources per node, the Trust Score column with its four parts on hover, and Provision Node and Rotate Keys once each runs a real action.
- [ ] **STU-136** `P1`: Keys & Access shows the access keys of the workspace with scopes, limits, expiry, last used, a generate dialog with name, scopes, rate and a copy control, a revoke confirmation and a rotate action. The copy names no outside tool protocol. Validator signing keys appear once Cerulea APIs lists real ones.
- [ ] **STU-137** `P1`: Governance shows the transaction class table and, per project, the authority, the change process and the quorum by class read from the Blueprint, in the production centred card look.
- [ ] **STU-138** `P1`: Smart Contracts shows the project picker and a card grid of the execution substrate and the WebAssembly and Ethereum Virtual Machine artefacts of the chosen project. Kind labels name no outside token standard.
- [ ] **STU-139** `P1`: Audit Logs shows the four cards Total Events, Today, Failures and Warnings, category chips, status chips, search, the event table with plain action wording and Export CSV of the rows shown.
- [ ] **STU-140** `P1`: State Snapshots shows the project selector, the counts, the checkpoint list with content address and section counts, Create Snapshot, Restore on the real restoration route, rename, and a schedule held by Cerulea APIs. Checkpoints are never deleted.
- [ ] **STU-141** `P1`: Integrations shows the counts, the connected services from the real driver set, an enable switch writing the Integrations section, the project selector, the real published surface of each deployment and the real webhook endpoints with the secret shown once.
- [ ] **STU-142** `P1`: Settings shows PROFILE with editable name, company and role, SECURITY with change password, the real second factor state, open sessions with Close, NOTIFICATIONS with stored preferences, DEVELOPER with the keys link and the real webhook secret, the subscription block with limits from the tier entitlements, members with invitations, and the delete account action backed by a real erasure.
- [ ] **STU-143** `P1`: The profile screen shows Back and Sign out, the identity card with inline name edit, account details without any internal identifier, plan and usage from the real usage route with catalogue tier names, stored notification preferences, the real second factor state, the real session count and the delete account action.
- [ ] **STU-144** `P1`: Every panel shares the loading state, the failure state with a fix sentence and Read again, and the empty state, drawn in the production style.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-132** `P1`: Add automated test verifying: Overview shows the time-of-day greeting, the long date, the real plan chip, the New Project button, five stat cards with measured values for Projects, Live, Drafts, Chains and requests, the project table with search, type chip, status chip, Open in Studio in the division address and a close action, the Quick Access panel, Recent Activity from the audit record, and Platform Health from node and driver readings. The attention list names a fix beside each open item.
- [ ] **STU-133** `P1`: Add automated test verifying: Projects shows the WORKSPACE overline, the filter bar with search, Type and Status and the count, the table with Project, Type, Status, Updated, Open and Close, the readiness column, and the production empty state. Close keeps every version readable.
- [ ] **STU-134** `P1`: Add automated test verifying: Networks shows the FLEET MANAGEMENT header, Deploy New Network, the four cards Live Networks, Total Networks, Combined rate and Consensus Health with measured values, the deployed networks table with height, rate, consensus, last block and region per row, and a View action that opens the Explorer of that deployment.
- [ ] **STU-135** `P1`: Add automated test verifying: Nodes shows the four cards Total Nodes, Active, Down or Degraded and Fault Tolerance from real node and validator states, the roster with resources per node, the Trust Score column with its four parts on hover, and Provision Node and Rotate Keys once each runs a real action.
- [ ] **STU-136** `P1`: Add automated test verifying: Keys & Access shows the access keys of the workspace with scopes, limits, expiry, last used, a generate dialog with name, scopes, rate and a copy control, a revoke confirmation and a rotate action. The copy names no outside tool protocol. Validator signing keys appear once Cerulea APIs lists real ones.
- [ ] **STU-137** `P1`: Add automated test verifying: Governance shows the transaction class table and, per project, the authority, the change process and the quorum by class read from the Blueprint, in the production centred card look.
- [ ] **STU-138** `P1`: Add automated test verifying: Smart Contracts shows the project picker and a card grid of the execution substrate and the WebAssembly and Ethereum Virtual Machine artefacts of the chosen project. Kind labels name no outside token standard.
- [ ] **STU-139** `P1`: Add automated test verifying: Audit Logs shows the four cards Total Events, Today, Failures and Warnings, category chips, status chips, search, the event table with plain action wording and Export CSV of the rows shown.
- [ ] **STU-140** `P1`: Add automated test verifying: State Snapshots shows the project selector, the counts, the checkpoint list with content address and section counts, Create Snapshot, Restore on the real restoration route, rename, and a schedule held by Cerulea APIs. Checkpoints are never deleted.
- [ ] **STU-141** `P1`: Add automated test verifying: Integrations shows the counts, the connected services from the real driver set, an enable switch writing the Integrations section, the project selector, the real published surface of each deployment and the real webhook endpoints with the secret shown once.
- [ ] **STU-142** `P1`: Add automated test verifying: Settings shows PROFILE with editable name, company and role, SECURITY with change password, the real second factor state, open sessions with Close, NOTIFICATIONS with stored preferences, DEVELOPER with the keys link and the real webhook secret, the subscription block with limits from the tier entitlements, members with invitations, and the delete account action backed by a real erasure.
- [ ] **STU-143** `P1`: Add automated test verifying: The profile screen shows Back and Sign out, the identity card with inline name edit, account details without any internal identifier, plan and usage from the real usage route with catalogue tier names, stored notification preferences, the real second factor state, the real session count and the delete account action.
- [ ] **STU-144** `P1`: Add automated test verifying: Every panel shares the loading state, the failure state with a fix sentence and Read again, and the empty state, drawn in the production style.

---

## [platform/apps/frontend/src/components/pricing/PricingPage.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/pricing/PricingPage.tsx)

**Requirements (6):**

- [ ] **STU-145** `P2`: The pricing page shows the tiers of the active division in the production layout, with the Enterprise contact card on the Dapps view, prices in US dollars, the feature list per tier and the plans shown to a signed out visitor.
- [ ] **STU-146** `P2`: Checkout refuses a tier outside the division, offers the add-ons of the tier with a quantity stepper and an order summary that shows one-time tiers as one-time, and continues to the hosted payment page of the live payments driver or completes in place on the local driver.
- [ ] **STU-147** `P2`: The checkout success page confirms the plan and sends the person to the billing screen.
- [ ] **STU-148** `P2`: The billing screen at /dashboard/billing shows the current plan card with status and price, the plan switcher with an impact dialog listing add-ons kept and removed, cancel at period end with a confirmation, the pending cancellation notice with Resume, add-on management with price summary and save, the chain data export charge for private tiers, the payment method section, the billing address form, tax identifiers of eight types, and the invoice table with view, download and load more.
- [ ] **STU-149** `P2`: Every billing action calls Cerulea APIs. Studio holds no payment key.
- [ ] **STU-150** `P1`: The control host maps / to /admin and /x to /admin/x. The operator role comes from the operator address list in the environment. A refused account is sent to the main host dashboard. /admin on the main host closes to other accounts.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-145** `P2`: Add automated test verifying: The pricing page shows the tiers of the active division in the production layout, with the Enterprise contact card on the Dapps view, prices in US dollars, the feature list per tier and the plans shown to a signed out visitor.
- [ ] **STU-146** `P2`: Add automated test verifying: Checkout refuses a tier outside the division, offers the add-ons of the tier with a quantity stepper and an order summary that shows one-time tiers as one-time, and continues to the hosted payment page of the live payments driver or completes in place on the local driver.
- [ ] **STU-147** `P2`: Add automated test verifying: The checkout success page confirms the plan and sends the person to the billing screen.
- [ ] **STU-148** `P2`: Add automated test verifying: The billing screen at /dashboard/billing shows the current plan card with status and price, the plan switcher with an impact dialog listing add-ons kept and removed, cancel at period end with a confirmation, the pending cancellation notice with Resume, add-on management with price summary and save, the chain data export charge for private tiers, the payment method section, the billing address form, tax identifiers of eight types, and the invoice table with view, download and load more.
- [ ] **STU-149** `P2`: Add automated test verifying: Every billing action calls Cerulea APIs. Studio holds no payment key.
- [ ] **STU-150** `P1`: Add automated test verifying: The control host maps / to /admin and /x to /admin/x. The operator role comes from the operator address list in the environment. A refused account is sent to the main host dashboard. /admin on the main host closes to other accounts.

---

## [platform/apps/frontend/src/app/admin/page.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/app/admin/page.tsx)

**Requirements (5):**

- [ ] **STU-151** `P1`: The administration frame is the production dark theme with the collapsible 252 pixel drawer, the top bar with a real search over users, projects and events, the real mode chip, the alert bell with a real count and the footer with sign out.
- [ ] **STU-152** `P1`: The brand block reads Cerulea operator and states that the role upgrades the platform and reads its health and reads no customer record.
- [ ] **STU-153** `P1`: The navigation holds Overview, Users, Projects, Deployments, Blockchain Ops, the intelligence monitor, Security, Billing, Support, Audit Logs and Limits under the sections Platform, Infrastructure, Operations and System. Every entry reaches a real page. A badge reads a real count or stays hidden.
- [ ] **STU-154** `P1`: Overview shows six cards with real counts, Platform Health from node and driver readings, real alerts from telemetry and a request chart over measured request counts.
- [ ] **STU-155** `P1`: Users shows search, a plan filter, and the table with plan, subscription status, project count, joined date and the second factor state. Projects shows filters and the table without an Open action, since the operator opens no Blueprint. Blockchain Ops shows cards per deployed system with measured values and the validator table with Trust Score parts. Security shows the four cards, the event log with the refusal filter and the sessions table. Audit Logs shows search, the action and status filters and the export.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-151** `P1`: Add automated test verifying: The administration frame is the production dark theme with the collapsible 252 pixel drawer, the top bar with a real search over users, projects and events, the real mode chip, the alert bell with a real count and the footer with sign out.
- [ ] **STU-152** `P1`: Add automated test verifying: The brand block reads Cerulea operator and states that the role upgrades the platform and reads its health and reads no customer record.
- [ ] **STU-153** `P1`: Add automated test verifying: The navigation holds Overview, Users, Projects, Deployments, Blockchain Ops, the intelligence monitor, Security, Billing, Support, Audit Logs and Limits under the sections Platform, Infrastructure, Operations and System. Every entry reaches a real page. A badge reads a real count or stays hidden.
- [ ] **STU-154** `P1`: Add automated test verifying: Overview shows six cards with real counts, Platform Health from node and driver readings, real alerts from telemetry and a request chart over measured request counts.
- [ ] **STU-155** `P1`: Add automated test verifying: Users shows search, a plan filter, and the table with plan, subscription status, project count, joined date and the second factor state. Projects shows filters and the table without an Open action, since the operator opens no Blueprint. Blockchain Ops shows cards per deployed system with measured values and the validator table with Trust Score parts. Security shows the four cards, the event log with the refusal filter and the sessions table. Audit Logs shows search, the action and status filters and the export.

---

## [platform/apps/frontend/src/components/AI/Assistant.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/components/AI/Assistant.tsx)

**Requirements (7):**

- [ ] **STU-156** `P1`: Deployments lists every deployment with its stages. Billing lists subscriptions and invoices. Support lists requests with a real count. Limits shows the operator limits route. The intelligence monitor shows the model serving state, allowances and the audit of turns.
- [ ] **STU-157** `P1`: The launcher reads Cerulea AI with the production gradient and sits clear of content. The panel is 420 pixels wide with the gradient header, the status line Project-aware or Discovery mode, the context chip, New conversation, Past conversations and Back to chat.
- [ ] **STU-158** `P1`: The panel opens itself once on a first visit over every screen until the person closes it.
- [ ] **STU-159** `P1`: Cerulea AI replies with typed cards rendered natively: diff with apply and discard, form, choice, preview, data, progress and artefact. The model emits the structure and the panel renders it.
- [ ] **STU-160** `P1`: Studio sends the division and the project with every request and gates Blueprint- changing actions on the agentic Cerulea AI entitlement of the tier.
- [ ] **STU-161** `P1`: The thread list, thread deletion and message history run through Cerulea APIs. A guest sees no saved history and is offered sign in.
- [ ] **STU-162** `P1`: Every greeting, prompt and notice follows the writing rules. The product carries one name, Cerulea AI. The disclaimer states that Cerulea AI may make mistakes and that critical details are verified.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-156** `P1`: Add automated test verifying: Deployments lists every deployment with its stages. Billing lists subscriptions and invoices. Support lists requests with a real count. Limits shows the operator limits route. The intelligence monitor shows the model serving state, allowances and the audit of turns.
- [ ] **STU-157** `P1`: Add automated test verifying: The launcher reads Cerulea AI with the production gradient and sits clear of content. The panel is 420 pixels wide with the gradient header, the status line Project-aware or Discovery mode, the context chip, New conversation, Past conversations and Back to chat.
- [ ] **STU-158** `P1`: Add automated test verifying: The panel opens itself once on a first visit over every screen until the person closes it.
- [ ] **STU-159** `P1`: Add automated test verifying: Cerulea AI replies with typed cards rendered natively: diff with apply and discard, form, choice, preview, data, progress and artefact. The model emits the structure and the panel renders it.
- [ ] **STU-160** `P1`: Add automated test verifying: Studio sends the division and the project with every request and gates Blueprint- changing actions on the agentic Cerulea AI entitlement of the tier.
- [ ] **STU-161** `P1`: Add automated test verifying: The thread list, thread deletion and message history run through Cerulea APIs. A guest sees no saved history and is offered sign in.
- [ ] **STU-162** `P1`: Add automated test verifying: Every greeting, prompt and notice follows the writing rules. The product carries one name, Cerulea AI. The disclaimer states that Cerulea AI may make mistakes and that critical details are verified.

---

## [platform/apps/frontend/src/lib/project-state.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/lib/project-state.ts)

**Requirements (2):**

- [ ] **STU-163** `P1`: Studio reads project, Blueprint and build state through one project state module and saves with the expected version. The build state holds foundation, compose, policies, substrate, step flags, disclosure level, wizard flag and the drafts area for canvas graphs and step drafts.
- [ ] **STU-164** `P1`: Browser storage holds the theme, the language and the autosave badge alone.

### Test file: [platform/apps/frontend/src/__tests__/blp023-roundtrip.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/__tests__/blp023-roundtrip.test.ts)

- [ ] **STU-163** `P1`: Verify in test: Studio reads project, Blueprint and build state through one project state module and saves with the expected version. The build state holds foundation, compose, policies, substrate, step flags, disclosure level, wizard flag and the drafts area for canvas graphs and step drafts.
- [ ] **STU-164** `P1`: Verify in test: Browser storage holds the theme, the language and the autosave badge alone.

---

## [platform/apps/frontend/src/lib/i18n.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/lib/i18n.ts)

**Requirements (1):**

- [ ] **STU-165** `P1`: The message catalogue holds every visible Studio string. A language awaiting its file reads in English. A literal left in a component fails the extraction test.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-165** `P1`: Add automated test verifying: The message catalogue holds every visible Studio string. A language awaiting its file reads in English. A literal left in a component fails the extraction test.

---

## [platform/apps/frontend/src/theme/theme.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/frontend/src/theme/theme.ts)

**Requirements (3):**

- [ ] **STU-166** `P1`: Studio, Explorer and Dashboard draw from one brand token set. The light theme is primary. Dark mode is available and the choice persists per browser. The focus ring and reduced motion remain for accessibility.
- [ ] **STU-167** `P1`: The brand folder, the favicon set, the touch icons and robots.txt ship with Studio. Framework sample images are removed.
- [ ] **STU-168** `P1`: No page in Studio, Explorer or Dashboard carries a hardcoded data array, an invented figure, a control with no handler or a section marked coming soon.

### Test file: NONE FOUND (Gap: add dedicated test file)

- [ ] **STU-166** `P1`: Add automated test verifying: Studio, Explorer and Dashboard draw from one brand token set. The light theme is primary. Dark mode is available and the choice persists per browser. The focus ring and reduced motion remain for accessibility.
- [ ] **STU-167** `P1`: Add automated test verifying: The brand folder, the favicon set, the touch icons and robots.txt ship with Studio. Framework sample images are removed.
- [ ] **STU-168** `P1`: Add automated test verifying: No page in Studio, Explorer or Dashboard carries a hardcoded data array, an invented figure, a control with no handler or a section marked coming soon.

---

