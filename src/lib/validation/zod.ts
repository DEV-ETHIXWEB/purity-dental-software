import { z } from "zod";

// Zod speeds itself up by building code from text, which this app's security
// policy blocks. It copes, but Firefox logs an error each time it tries.
z.config({ jitless: true });

export { z };
