/// Wire-protocol command opcodes (Python `COMMAND` in radiacode/types.py).
public enum Command: Int, CaseIterable, Sendable {
    case GET_STATUS = 0x0005
    case SET_EXCHANGE = 0x0007
    case GET_VERSION = 0x000A
    case GET_SERIAL = 0x000B
    case FW_IMAGE_GET_INFO = 0x0012
    case FW_SIGNATURE = 0x0101
    case RD_HW_CONFIG = 0x0807
    case RD_VIRT_SFR = 0x0824
    case WR_VIRT_SFR = 0x0825
    case RD_VIRT_STRING = 0x0826
    case WR_VIRT_STRING = 0x0827
    case RD_VIRT_SFR_BATCH = 0x082A
    case WR_VIRT_SFR_BATCH = 0x082B
    case RD_FLASH = 0x081C
    case SET_TIME = 0x0A04

    public var value: Int { rawValue }
}
