/// Display orientation (Python `DisplayDirection` in radiacode/types.py).
public enum DisplayDirection: Int, CaseIterable, Sendable {
    case AUTO = 0
    case RIGHT = 1
    case LEFT = 2

    public var value: Int { rawValue }
}
