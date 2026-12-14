import { useMemo } from 'react';
import {
  FirecallContext,
  FirecallContextType,
  useLastOrSelectedFirecall,
} from '../../hooks/useFirecall';
import useCrewAssignments from '../../hooks/useCrewAssignments';
import { CrewFunktionenProvider } from '../../hooks/useCrewFunktionen';
import useGroupCrewFunktionen from '../../hooks/useGroupCrewFunktionen';

export default function FirecallProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const firecall = useLastOrSelectedFirecall();
  const firecallId = firecall.firecall?.id;
  const { crewAssignments, assignVehicle, updateFunktion } =
    useCrewAssignments(firecallId);
  // Kürzel und Farben der Funktionen kommen aus der Gruppe des Einsatzes.
  const crewFunktionen = useGroupCrewFunktionen(firecall.firecall?.group);

  const value: FirecallContextType = useMemo(
    () => ({
      ...firecall,
      crewAssignments,
      assignVehicle,
      updateFunktion,
    }),
    [firecall, crewAssignments, assignVehicle, updateFunktion]
  );

  return (
    <FirecallContext.Provider value={value}>
      <CrewFunktionenProvider funktionen={crewFunktionen}>{children}</CrewFunktionenProvider>
    </FirecallContext.Provider>
  );
}
