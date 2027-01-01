import type { useTranslations } from 'next-intl';
import type { SkippedVehicle } from '../../common/crewProposal/vehiclePlan';

/** Why a vehicle stays empty, e.g. „TLF: 1 Person fehlt". */
export function skippedText(
  vehicle: SkippedVehicle,
  t: ReturnType<typeof useTranslations<'crewDispatch'>>,
): string {
  const { name } = vehicle;
  switch (vehicle.reason) {
    case 'driver':
      return t('notStaffedDriver', { name });
    case 'qualified':
      return t('notStaffedQualified', { name, count: vehicle.missing });
    case 'persons':
      return t('notStaffedPersons', { name, count: vehicle.missing });
  }
}
