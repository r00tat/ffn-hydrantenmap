import type { CrewAssignment, Fzg } from '../../components/firebase/firestore';
import { findPersonForRecipient, type FahrtenbuchPerson } from '../fahrtenbuch';
import { isReserve } from '../personal';
import { einsatzmittelKategorie, einsatzmittelStaerke, parseBesatzung } from '../vehicle-utils';
import { sanitizeAppQualifications } from './appQualifications';
import { sanitizePersonRanks, type EinteilungRules } from './einteilungRules';
import type { ProposalInput, ProposalPerson, ProposalVehicle } from './proposeCrew';

/**
 * Baut die Eingabe des Vorschlags aus dem, was die Einteilung ohnehin hat:
 * Personen der Einteilung, aktive Fahrzeuge, Personalstand und Regeln.
 *
 * Die Qualifikationen kommen von der Person der Einteilung (mit der Zusage aus
 * BlaulichtSMS übernommen), der Rang der Person aus dem Personalstand — über
 * die BlaulichtSMS-ID oder den eindeutigen Namen verbunden. Wer sich so nicht
 * zuordnen lässt, hat überall den Rang 99. Dazu kommen die Kürzel, die nur in
 * der Einsatzkarte gepflegt sind (`zusatzQualifikationen`, etwa TEC).
 *
 * Reservisten (`reserve` am Personaleintrag) teilt der Vorschlag nie ein. Wer
 * trotzdem schon auf einem Fahrzeug steht, bleibt dort und belegt seinen Platz.
 */
export function buildProposalInput({
  persons,
  vehicles,
  personal,
  rules,
}: {
  persons: readonly CrewAssignment[];
  vehicles: readonly Fzg[];
  personal: readonly FahrtenbuchPerson[];
  rules: EinteilungRules;
}): ProposalInput {
  // Über ID oder eindeutigen Namen: Die Empfänger-IDs der Alarme sind je
  // Alarm neu (findPersonForRecipient).
  const linkedPerson = (a: CrewAssignment) =>
    findPersonForRecipient(personal, { recipientId: a.recipientId, name: a.name });
  const proposalPersons: ProposalPerson[] = persons
    .filter((a): a is CrewAssignment & { id: string } => !!a.id)
    .filter((a) => !!a.vehicleId || !isReserve(linkedPerson(a) ?? {}))
    .map((a) => {
      const linked = linkedPerson(a);
      return {
        id: a.id,
        name: a.name,
        vehicleId: a.vehicleId,
        funktion: a.funktion,
        qualifications: [
          ...new Set([
            ...(a.qualifications ?? []).map((q) => q.shortForm),
            ...sanitizeAppQualifications(linked?.zusatzQualifikationen),
          ]),
        ],
        personRanks: sanitizePersonRanks(linked?.qualifikationRang),
      };
    });

  const proposalVehicles: ProposalVehicle[] = vehicles
    .filter((v): v is Fzg & { id: string } => !!v.id)
    .map((v) => ({ id: v.id, name: v.name, seats: vehicleSeats(v, rules) }));

  return { persons: proposalPersons, vehicles: proposalVehicles, rules };
}

/**
 * Sitzplätze: die Zahl aus den Regeln, sonst die Stärke am Fahrzeug — die
 * fehlt bei Fahrzeugen, die in der Einteilung aktiviert wurden.
 */
export function vehicleSeats(
  vehicle: Fzg,
  rules: { vehicles: readonly { vehicleName: string; seats?: number }[] } | undefined,
): number | undefined {
  const fromRules = rules?.vehicles.find((v) => v.vehicleName === vehicle.name)?.seats;
  if (fromRules !== undefined) return fromRules;
  const besatzung = parseBesatzung(vehicle.besatzung);
  return besatzung > 0
    ? einsatzmittelStaerke(besatzung, einsatzmittelKategorie({ name: vehicle.name, kategorie: vehicle.kategorie }))
    : undefined;
}

export interface OverfilledVehicle {
  vehicleId: string;
  name: string;
  count: number;
  seats: number;
}

/**
 * Fahrzeuge mit mehr eingeteilten Personen als Sitzplätzen (`vehicleSeats`).
 * Nur ein Hinweis, keine Sperre: Beim Einteilen von Hand darf man erst zu
 * viele setzen und danach umverteilen. Ohne bekannte Sitzzahl keine Warnung.
 */
export function overfilledVehicles(
  vehicles: readonly Fzg[],
  crew: readonly Pick<CrewAssignment, 'vehicleId'>[],
  rules: EinteilungRules | undefined,
): OverfilledVehicle[] {
  return vehicles.flatMap((vehicle) => {
    if (!vehicle.id) return [];
    const seats = vehicleSeats(vehicle, rules);
    if (seats === undefined) return [];
    const count = crew.filter((c) => c.vehicleId === vehicle.id).length;
    return count > seats ? [{ vehicleId: vehicle.id, name: vehicle.name, count, seats }] : [];
  });
}
