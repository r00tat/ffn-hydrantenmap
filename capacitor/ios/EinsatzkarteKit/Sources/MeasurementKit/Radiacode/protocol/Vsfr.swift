/// Virtual SFR identifiers (Python `VSFR` in radiacode/types.py).
///
/// ``format`` corresponds to the Python `struct` format string from
/// `_VSFR_FORMATS`; `nil` for entries with no registered format.
///
/// NOTE: `SYS_FW_VER_BT` keeps the Python literal `0xFFFF010` (7 hex digits) as
/// written in the source. Do NOT pad it to `0xFFFFF010`.
public enum Vsfr: Int, CaseIterable, Sendable {
    case DEVICE_CTRL = 0x0500
    case DEVICE_LANG = 0x0502
    case DEVICE_ON = 0x0503
    case DEVICE_TIME = 0x0504

    case DISP_CTRL = 0x0510
    case DISP_BRT = 0x0511
    case DISP_CONTR = 0x0512
    case DISP_OFF_TIME = 0x0513
    case DISP_ON = 0x0514
    case DISP_DIR = 0x0515
    case DISP_BACKLT_ON = 0x0516

    case SOUND_CTRL = 0x0520
    case SOUND_VOL = 0x0521
    case SOUND_ON = 0x0522
    case SOUND_BUTTON = 0x0523

    case VIBRO_CTRL = 0x0530
    case VIBRO_ON = 0x0531

    case LEDS_CTRL = 0x0540
    case LED0_BRT = 0x0541
    case LED1_BRT = 0x0542
    case LED2_BRT = 0x0543
    case LED3_BRT = 0x0544
    case LEDS_ON = 0x0545

    case ALARM_MODE = 0x05E0
    case PLAY_SIGNAL = 0x05E1

    case MS_CTRL = 0x0600
    case MS_MODE = 0x0601
    case MS_SUB_MODE = 0x0602
    case MS_RUN = 0x0603

    case BLE_TX_PWR = 0x0700

    case DR_LEV1_uR_h = 0x8000
    case DR_LEV2_uR_h = 0x8001
    case DS_LEV1_100uR = 0x8002
    case DS_LEV2_100uR = 0x8003
    case DS_UNITS = 0x8004
    case CPS_FILTER = 0x8005
    case RAW_FILTER = 0x8006
    case DOSE_RESET = 0x8007
    case CR_LEV1_cp10s = 0x8008
    case CR_LEV2_cp10s = 0x8009

    case USE_nSv_h = 0x800C

    case CHN_TO_keV_A0 = 0x8010
    case CHN_TO_keV_A1 = 0x8011
    case CHN_TO_keV_A2 = 0x8012
    case CR_UNITS = 0x8013
    case DS_LEV1_uR = 0x8014
    case DS_LEV2_uR = 0x8015

    case CPS = 0x8020
    case DR_uR_h = 0x8021
    case DS_uR = 0x8022

    case TEMP_degC = 0x8024
    case ACC_X = 0x8025
    case ACC_Y = 0x8026
    case ACC_Z = 0x8027
    case OPT = 0x8028

    case RAW_TEMP_degC = 0x8033
    case TEMP_UP_degC = 0x8034
    case TEMP_DN_degC = 0x8035

    case VBIAS_mV = 0xC000
    case COMP_LEV = 0xC001
    case CALIB_MODE = 0xC002
    case DPOT_RDAC = 0xC004
    case DPOT_RDAC_EEPROM = 0xC005
    case DPOT_TOLER = 0xC006

    case SYS_MCU_ID0 = 0xFFFF0000
    case SYS_MCU_ID1 = 0xFFFF0001
    case SYS_MCU_ID2 = 0xFFFF0002

    case SYS_DEVICE_ID = 0xFFFF0005
    case SYS_SIGNATURE = 0xFFFF0006
    case SYS_RX_SIZE = 0xFFFF0007
    case SYS_TX_SIZE = 0xFFFF0008
    case SYS_BOOT_VERSION = 0xFFFF0009
    case SYS_TARGET_VERSION = 0xFFFF000A
    case SYS_STATUS = 0xFFFF000B
    case SYS_MCU_VREF = 0xFFFF000C
    case SYS_MCU_TEMP = 0xFFFF000D
    case SYS_FW_VER_BT = 0xFFFF010

    /// Register id as a signed 32-bit value, like the Kotlin `Int`.
    public var value: Int { toInt32(Int64(rawValue)) }

    public var format: VsfrFormat? {
        switch self {
        case .DEVICE_CTRL, .DEVICE_LANG, .DISP_CTRL, .DISP_BRT, .DISP_CONTR, .DISP_DIR, .SOUND_VOL,
             .VIBRO_CTRL, .ALARM_MODE, .PLAY_SIGNAL, .BLE_TX_PWR, .CPS_FILTER, .DPOT_RDAC,
             .DPOT_RDAC_EEPROM, .DPOT_TOLER:
            return .ThreeXByte
        case .DEVICE_ON, .DISP_ON, .DISP_BACKLT_ON, .SOUND_ON, .VIBRO_ON, .MS_RUN, .DS_UNITS,
             .DOSE_RESET, .USE_nSv_h, .CR_UNITS, .CALIB_MODE:
            return .ThreeXBool
        case .DEVICE_TIME, .DISP_OFF_TIME, .DR_LEV1_uR_h, .DR_LEV2_uR_h, .DS_LEV1_100uR,
             .DS_LEV2_100uR, .CR_LEV1_cp10s, .CR_LEV2_cp10s, .DS_LEV1_uR, .DS_LEV2_uR, .CPS,
             .DR_uR_h, .DS_uR, .SYS_MCU_ID0, .SYS_MCU_ID1, .SYS_MCU_ID2, .SYS_DEVICE_ID,
             .SYS_SIGNATURE, .SYS_BOOT_VERSION, .SYS_TARGET_VERSION, .SYS_STATUS:
            return .U32
        case .SOUND_CTRL, .OPT, .VBIAS_mV, .SYS_RX_SIZE, .SYS_TX_SIZE:
            return .TwoXUShort
        case .SOUND_BUTTON, .LEDS_CTRL, .LED0_BRT, .LED1_BRT, .LED2_BRT, .LED3_BRT, .LEDS_ON,
             .MS_CTRL, .MS_MODE, .MS_SUB_MODE, .RAW_FILTER, .SYS_FW_VER_BT:
            return nil
        case .CHN_TO_keV_A0, .CHN_TO_keV_A1, .CHN_TO_keV_A2, .TEMP_degC, .RAW_TEMP_degC,
             .TEMP_UP_degC, .TEMP_DN_degC:
            return .F32
        case .ACC_X, .ACC_Y, .ACC_Z, .COMP_LEV:
            return .TwoXShort
        case .SYS_MCU_VREF, .SYS_MCU_TEMP:
            return .I32
        }
    }
}
