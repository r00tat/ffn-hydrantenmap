import Foundation

/// Typed replacement for the Python module's mix of `assert` failures and
/// generic exceptions. The cases mirror the Python sites one to one:
///  - `IncompatibleFirmware`: firmware check in `RadiaCode.__init__`
///  - `HeaderMismatch`: `assert req_header == resp_header`
///  - `BadRetcode`: `assert retcode == 1`
///  - `SizeMismatch`: `assert r.size() == flen`, `assert r.size() == 0`
///  - `InvalidValidityFlags`: validity-flags check in `batch_read_vsfrs`
///  - `UnsupportedSpectrumFormatVersion`: assert in `decode_RC_VS_SPECTRUM`
///  - `InvalidArgument`: `ValueError` / `assert lang in {...}`
public enum RadiaCodeException: Error, Equatable, LocalizedError {
    case IncompatibleFirmware(version: String)
    case HeaderMismatch(reqHex: String, respHex: String)
    case BadRetcode(context: String, retcode: Int64)
    case SizeMismatch(context: String, got: Int, expected: Int)
    case InvalidValidityFlags(got: Int, expected: Int)
    case UnsupportedSpectrumFormatVersion(Int)
    case InvalidArgument(String)

    public var message: String {
        switch self {
        case .IncompatibleFirmware(let version):
            return "Incompatible firmware \(version), >=4.8 required. "
                + "Upgrade device firmware or pass ignoreFirmwareCompatibilityCheck=true."
        case .HeaderMismatch(let reqHex, let respHex):
            return "req=\(reqHex) resp=\(respHex)"
        case .BadRetcode(let context, let retcode):
            return "\(context): got retcode \(retcode)"
        case .SizeMismatch(let context, let got, let expected):
            return "\(context): got size \(got), expected \(expected)"
        case .InvalidValidityFlags(let got, let expected):
            return "Unexpected validity flags, bad vsfr_id? "
                + "\(String(got, radix: 2)) != \(String(expected, radix: 2))"
        case .UnsupportedSpectrumFormatVersion(let v):
            return "unsupported format_version=\(v)"
        case .InvalidArgument(let message):
            return message
        }
    }

    public var errorDescription: String? { message }
}
