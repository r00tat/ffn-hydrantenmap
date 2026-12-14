'use client';

import { useCrewForVehicle } from '../../hooks/useFirecall';
import { DEFAULT_CREW_FUNKTION } from '../../common/crewFunktionen';
import useCrewFunktionen from '../../hooks/useCrewFunktionen';

export default function VehicleCrewPopup({
  vehicleId,
}: {
  vehicleId: string;
}) {
  const crew = useCrewForVehicle(vehicleId);
  const funktionen = useCrewFunktionen();

  if (crew.length === 0) return null;

  return (
    <>
      <br />
      <span
        style={{
          borderTop: '1px solid #ccc',
          display: 'block',
          marginTop: 4,
          paddingTop: 4,
        }}
      >
        {crew.map((c) => (
          <span key={c.id}>
            {c.name}
            {(c.funktion || DEFAULT_CREW_FUNKTION) !== DEFAULT_CREW_FUNKTION &&
              ` (${funktionen.get(c.funktion).shortForm})`}
            <br />
          </span>
        ))}
      </span>
    </>
  );
}
