import type { User } from "../shared/types";

export type Env = { DB: D1Database; FILES?: R2Bucket; SETUP_CODE?: string };
export type App = { Bindings: Env; Variables: { user: User } };
