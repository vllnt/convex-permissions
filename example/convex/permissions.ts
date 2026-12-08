import { Permissions } from "../../src/client";

import { components } from "./_generated/api";

/**
 * Host-app wrappers. The host owns auth: resolve identity here, then pass an
 * opaque `subjectRef` into the component client. These thin wrappers exist so the
 * test suite can exercise every public client method end to end.
 */
export const permissions = new Permissions(components.permissions);
