/// Sum type of the records emitted by ``DataBufDecoder``.
///
/// Groups that Python silently consumes (e.g. `GRP_UserData`, `GRP_AccelData`)
/// have no case here: the decoder advances past their payload but emits no record.
public enum DataBufRecord: Hashable, Sendable {
    case RealTime(RealTimeData)
    case Raw(RawData)
    case DoseRate(DoseRateDB)
    case Rare(RareData)
    case Evt(Event)
}
