import type { FeatureId } from '../../common/features';

/**
 * Assistant and MCP tools that write to a module. Only creating a team is
 * listed: running teams must be brought to an end even if the module was
 * switched off meanwhile. Pure calculations touch no group data.
 */
export const TOOL_FEATURES: Readonly<Record<string, FeatureId | undefined>> = {
  createGb: 'geschaeftsbuch',
  createFahrtenbuchEntry: 'fahrtenbuch',
  getFahrtenbuchCounters: 'fahrtenbuch',
  createAtemschutzTrupp: 'atemschutz',
};

/** Read aloud and handed to the model, hence German like the other tool answers. */
export const TOOL_DISABLED_MESSAGE = 'Diese Funktion ist für die Gruppe des Einsatzes nicht aktiviert.';
