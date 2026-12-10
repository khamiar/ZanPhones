# ZanPhones development guidance

Use these project instructions on future implementation prompts. Keep the existing React/Vite frontend and Django API conventions unless a task calls for changing them.

## Engineering workflow

- First inspect the relevant page, shared components, styles, and API/data flow. Trace the behavior before changing it.
- State the intended behavior and likely files, then make the smallest complete change that fits current architecture.
- Keep request, loading, error, empty, and success states coherent. Preserve existing business behavior unless the request includes changing it.
- Avoid speculative CSS overrides. Find the owning layout or conflicting parent rule and fix the cause. Reuse shared components and design tokens where practical.
- Do not add or run tests unless the user asks. For implementation work, a production build or focused static check may be used to catch integration errors.
- Review the diff for regressions, accessibility, responsive layout, and accidental scope expansion.

## Product and interface design

- Start UI work by understanding the user goal, product context, and existing visual system. Make deliberate design choices instead of defaulting to generic templates.
- Keep ZanPhones' current identity: deep green, lime accents, warm neutral surfaces, Manrope display text, and DM Sans body text. Extend it consistently; don't replace the brand palette without a direct request.
- Prefer clear hierarchy, readable type, consistent spacing, real product imagery, and focused calls to action. Reduce decorative clutter.
- Design loading, empty, error, success, disabled, hover, focus-visible, and active states where relevant. Keep skeleton geometry aligned with the real content layout.
- Make layouts responsive and usable with keyboard, pointer, and touch. Use semantic HTML, accessible labels, visible focus, sufficient contrast, and touch targets around 44px where feasible.
- Motion must explain state or provide useful feedback. Keep it brief and purposeful, and respect `prefers-reduced-motion`.
- Keep copy clear, concise, and specific to the action or state.

## Security

- For security-sensitive changes or explicit audit requests, trace input from source to use, identify trust boundaries and authorization checks, and verify findings against code paths before reporting them.
- Prefer concrete, reproducible findings with impact and location. Do not claim a vulnerability from a pattern alone without checking its context.
- Do not expose secrets, weaken validation or authorization, or add unsafe handling of user-controlled HTML, URLs, files, or shell input.

## Reference skills

These repositories informed the guidance above. Consult the relevant source when a task needs deeper workflow detail; do not install or copy a whole skill unless asked.

- Engineering process: [obra/superpowers](https://github.com/obra/superpowers), [mattpocock/skills](https://github.com/mattpocock/skills)
- UI direction and critique: [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill), [Nutlope/hallmark](https://github.com/Nutlope/hallmark), [bergside/awesome-design-skills](https://github.com/bergside/awesome-design-skills), [pbakaus/impeccable](https://github.com/pbakaus/impeccable), [arla6ka/design.how](https://github.com/arla6ka/design.how), [alchaincyf/huashu-design](https://github.com/alchaincyf/huashu-design)
- Motion and interaction: [kylezantos/design-motion-principles](https://github.com/kylezantos/design-motion-principles), [emilkowalski/skills](https://github.com/emilkowalski/skills)
- Brand systems: [fatihaydost/brand-identity-skill](https://github.com/fatihaydost/brand-identity-skill)
- Security reviews: [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill), [trailofbits/skills](https://github.com/trailofbits/skills)
