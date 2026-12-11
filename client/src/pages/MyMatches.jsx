import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Users,
  Shield,
  MessageCircle,
  ExternalLink,
  RefreshCw,
  Info,
  KeyRound,
  MapPin,
  Copy,
  CheckCircle2,
  Hourglass,
  XCircle,
  Trophy,
  X,
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

// Validate and normalize a WhatsApp group / invite URL
export const getValidWhatsAppUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || /^tba$/i.test(trimmed)) return '';
  const candidate =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const isWhatsAppHost =
      host === 'chat.whatsapp.com' ||
      host === 'wa.me' ||
      host === 'whatsapp.com' ||
      host === 'www.whatsapp.com' ||
      host === 'api.whatsapp.com';
    if (!isWhatsAppHost) return '';
    if (!parsed.pathname || parsed.pathname === '/') return '';
    return parsed.toString();
  } catch {
    return '';
  }
};

export const formatMatchDateDisplay = (item) => {
  if (!item) return 'TBA';
  if (item.date && String(item.date).trim()) {
    const raw = String(item.date).trim();
    const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const d = new Date(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T00:00:00+05:30`);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      }
    }
    return raw;
  }
  if (item.slotTime) {
    const d = new Date(item.slotTime);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
  }
  return 'TBA';
};

export default function MyMatches() {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [credentialsModal, setCredentialsModal] = useState(null);
  const [infoModal, setInfoModal] = useState(null);
  const [copiedField, setCopiedField] = useState(null);

  const getUserInfo = useCallback(() => {
    try {
      return JSON.parse(localStorage.getItem('userInfo') || 'null');
    } catch {
      return null;
    }
  }, []);

  const userInfo = getUserInfo();

  const fetchBookings = useCallback(async (isBackground = false) => {
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) {
      setLoading(false);
      return;
    }
    try {
      if (isBackground) setRefreshing(true);
      const { data } = await axios.get(`${API_URL}/api/bookings/my`, {
        headers: { Authorization: `Bearer ${currentUsr.token}` },
      });
      setBookings(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching my matches:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [getUserInfo]);

  useEffect(() => {
    fetchBookings(false);
  }, [fetchBookings]);

  const handleOpenCredentials = async (slot) => {
    const currentUsr = getUserInfo();
    if (!currentUsr?.token || !slot?._id) return;
    setCredentialsModal({ slot, data: null, loading: true, error: null });
    try {
      const { data } = await axios.get(`${API_URL}/api/slots/${slot._id}/room-credentials`, {
        headers: { Authorization: `Bearer ${currentUsr.token}` },
      });
      setCredentialsModal({ slot, data, loading: false, error: null });
    } catch (err) {
      setCredentialsModal({
        slot,
        data: null,
        loading: false,
        error: err.response?.data?.message || 'Unable to fetch room credentials.',
      });
    }
  };

  const handleOpenInfo = async (slot) => {
    if (!slot?._id) return;
    setInfoModal({ slot, loading: true });
    try {
      const { data } = await axios.get(`${API_URL}/api/slots/${slot._id}`);
      setInfoModal({ slot: data || slot, loading: false });
    } catch {
      setInfoModal({ slot, loading: false });
    }
  };

  const copyText = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  return (
    <div className="ts-page-wrapper fade-in" style={{ paddingBottom: '5.5rem' }}>
      {/* Screen Header */}
      <div className="category-screen-header" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button type="button" className="category-back-btn" onClick={() => navigate('/')} aria-label="Go back">
            <ArrowLeft size={18} />
          </button>
          <div>
            <h2 className="category-screen-title" style={{ margin: 0 }}>My Matches</h2>
            <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              {bookings.length} {bookings.length === 1 ? 'Booked Entry' : 'Booked Entries'}
            </span>
          </div>
        </div>

        {userInfo?.token && (
          <button
            type="button"
            onClick={() => fetchBookings(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              background: 'rgba(139, 92, 246, 0.16)',
              border: '1px solid rgba(139, 92, 246, 0.38)',
              borderRadius: '8px',
              padding: '6px 11px',
              color: '#c084fc',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={13} className={refreshing ? 'is-spinning' : ''} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {/* Main Content */}
      {!userInfo?.token ? (
        <div style={{
          textAlign: 'center',
          padding: '3rem 1.25rem',
          marginTop: '1rem',
          background: 'rgba(15, 12, 30, 0.7)',
          border: '1px solid rgba(139, 92, 246, 0.28)',
          borderRadius: '18px',
        }}>
          <Shield size={42} style={{ color: '#c084fc', margin: '0 auto 0.85rem', opacity: 0.7 }} />
          <h3 style={{ color: '#ffffff', marginBottom: '0.35rem' }}>Sign In Required</h3>
          <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginBottom: '1.2rem' }}>
            Please sign in to view your booked matches, match dates, room credentials, and WhatsApp group links.
          </p>
          <button
            type="button"
            onClick={() => navigate('/user/login', { state: { from: '/my-matches' } })}
            style={{
              background: 'linear-gradient(135deg, #7c3aed, #a855f7)',
              border: 'none',
              color: '#fff',
              padding: '0.65rem 1.5rem',
              borderRadius: '10px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Sign In Now
          </button>
        </div>
      ) : loading ? (
        <div style={{ textAlign: 'center', padding: '4rem 1rem', color: '#a78bfa' }}>
          <div className="spinner" style={{ margin: '0 auto 1rem' }} />
          <p style={{ fontWeight: 700 }}>Loading Your Booked Matches...</p>
        </div>
      ) : bookings.length === 0 ? (
        <div style={{
          textAlign: 'center',
          padding: '3.25rem 1.25rem',
          marginTop: '1rem',
          background: 'rgba(15, 12, 30, 0.7)',
          border: '1px solid rgba(139, 92, 246, 0.25)',
          borderRadius: '18px',
        }}>
          <Calendar size={44} style={{ color: '#a855f7', margin: '0 auto 0.85rem', opacity: 0.65 }} />
          <h3 style={{ color: '#fff', marginBottom: '0.35rem' }}>No Matches Booked Yet</h3>
          <p style={{ color: '#94a3b8', fontSize: '0.84rem', maxWidth: '340px', margin: '0 auto 1.25rem' }}>
            Book a scrim or tournament slot from Today Slots to see your schedule and WhatsApp group links here.
          </p>
          <button
            type="button"
            onClick={() => navigate('/slots')}
            style={{
              background: 'linear-gradient(135deg, #7c3aed, #a855f7)',
              border: 'none',
              color: '#fff',
              padding: '0.65rem 1.5rem',
              borderRadius: '10px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Explore Today Slots
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '0.75rem' }}>
          {bookings.map((booking) => {
            const isSlot = booking.type === 'slot' || Boolean(booking.slotId);
            const eventObj = isSlot ? booking.slotId : booking.tournamentId;
            const title = isSlot
              ? (eventObj?.matchName || 'Match Slot')
              : (eventObj?.title || 'Tournament');
            const matchDate = formatMatchDateDisplay(eventObj);
            const primaryTiming = eventObj?.scheduleMatches?.[0]?.time || eventObj?.timing || (isSlot ? 'TBA' : 'See Tournament Details');
            const scheduleList = Array.isArray(eventObj?.scheduleMatches) ? eventObj.scheduleMatches : [];
            const isPaid = booking.paymentStatus === 'paid';
            const isPendingVerify = booking.paymentStatus === 'pending_verification' || booking.paymentStatus === 'pending';
            const rawWa = booking.whatsappLink || eventObj?.whatsappLink || eventObj?.customLink || '';
            const validWaUrl = isPaid ? getValidWhatsAppUrl(rawWa) : '';
            const bookedOn = booking.paidAt || booking.createdAt;
            const bookedOnFormatted = bookedOn
              ? new Date(bookedOn).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
              : '';

            return (
              <div
                key={booking._id}
                className="cat-slot-card-item"
                style={{
                  borderColor: isPaid ? 'rgba(34, 197, 94, 0.4)' : isPendingVerify ? 'rgba(245, 158, 11, 0.4)' : 'rgba(239, 68, 68, 0.35)',
                }}
              >
                {/* Top Status & Date Bar */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  paddingBottom: '0.6rem',
                  borderBottom: '1px solid rgba(139, 92, 246, 0.18)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: 'rgba(139, 92, 246, 0.16)',
                      border: '1px solid rgba(139, 92, 246, 0.4)',
                      color: '#e9d5ff',
                      borderRadius: '6px',
                      padding: '3px 8px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                    }}>
                      <Calendar size={12} color="#c084fc" />
                      {matchDate}
                    </span>

                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: 'rgba(56, 189, 248, 0.12)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      color: '#7dd3fc',
                      borderRadius: '6px',
                      padding: '3px 8px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                    }}>
                      <Clock size={12} />
                      {primaryTiming}
                    </span>

                    {eventObj?.lobby && (
                      <span className="cat-slot-lobby-badge" style={{ fontSize: '0.68rem' }}>
                        {eventObj.lobby}
                      </span>
                    )}
                  </div>

                  {/* Booked Status Badge */}
                  {isPaid ? (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: 'rgba(34, 197, 94, 0.18)',
                      border: '1px solid rgba(34, 197, 94, 0.5)',
                      color: '#4ade80',
                      borderRadius: '999px',
                      padding: '3px 10px',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                    }}>
                      <CheckCircle2 size={13} />
                      BOOKED
                    </span>
                  ) : isPendingVerify ? (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: 'rgba(245, 158, 11, 0.18)',
                      border: '1px solid rgba(245, 158, 11, 0.5)',
                      color: '#fbbf24',
                      borderRadius: '999px',
                      padding: '3px 10px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                    }}>
                      <Hourglass size={13} />
                      PENDING VERIFICATION
                    </span>
                  ) : (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: 'rgba(239, 68, 68, 0.16)',
                      border: '1px solid rgba(239, 68, 68, 0.45)',
                      color: '#f87171',
                      borderRadius: '999px',
                      padding: '3px 10px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                    }}>
                      <XCircle size={13} />
                      {(booking.paymentStatus || 'FAILED').toUpperCase()}
                    </span>
                  )}
                </div>

                {/* Match Title & Team Name Row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
                  <div>
                    <h3 className="cat-slot-card-title" style={{ whiteSpace: 'normal' }}>
                      {title}
                    </h3>
                    {eventObj?.category && (
                      <span style={{ fontSize: '0.7rem', color: '#a78bfa', fontWeight: 700 }}>
                        {eventObj.category} {eventObj.mode ? `• ${eventObj.mode}` : ''}
                      </span>
                    )}
                  </div>

                  {/* Booked Team Pill */}
                  <div style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(168, 85, 247, 0.3)',
                    borderRadius: '10px',
                    padding: '5px 10px',
                  }}>
                    {booking.teamLogo ? (
                      <img
                        src={booking.teamLogo}
                        alt={booking.teamName}
                        style={{ width: '24px', height: '24px', borderRadius: '6px', objectFit: 'cover' }}
                      />
                    ) : (
                      <Shield size={15} color="#c084fc" />
                    )}
                    <div style={{ lineHeight: 1.2 }}>
                      <div style={{ fontSize: '0.6rem', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>Team</div>
                      <div style={{ fontSize: '0.8rem', color: '#ffffff', fontWeight: 800 }}>{booking.teamName || 'Your Team'}</div>
                    </div>
                  </div>
                </div>

                {/* Match Schedule Breakdown (if multiple matches) */}
                {scheduleList.length > 0 && (
                  <div className="cat-slot-matches-grid">
                    {scheduleList.slice(0, 4).map((m, mIdx) => (
                      <div key={mIdx} className="cat-slot-match-chip">
                        <span className="cat-slot-match-map">
                          {m.label || `MATCH ${m.matchNumber || mIdx + 1}`}{m.map ? ` (${m.map})` : ''}
                        </span>
                        <span className="cat-slot-match-time">{m.time || 'TBA'}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Booking Information Details Box */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                  gap: '0.5rem',
                  background: 'rgba(10, 7, 24, 0.78)',
                  border: '1px solid rgba(139, 92, 246, 0.18)',
                  borderRadius: '10px',
                  padding: '0.65rem 0.8rem',
                  fontSize: '0.73rem',
                }}>
                  <div>
                    <div style={{ color: '#64748b', fontSize: '0.64rem', fontWeight: 700, textTransform: 'uppercase' }}>Booking Ref</div>
                    <div style={{ color: '#e2e8f0', fontFamily: 'monospace', fontWeight: 700, wordBreak: 'break-all' }}>
                      {booking.merchantTransactionId || String(booking._id).slice(-8).toUpperCase()}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: '0.64rem', fontWeight: 700, textTransform: 'uppercase' }}>Fee / Method</div>
                    <div style={{ color: '#e2e8f0', fontWeight: 700 }}>
                      {Number(booking.amount || 0) === 0 ? 'FREE' : `₹${booking.amount}`} · {(booking.paymentMethod || 'wallet').toUpperCase()}
                    </div>
                  </div>
                  {booking.utrNumber && (
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.64rem', fontWeight: 700, textTransform: 'uppercase' }}>UTR Number</div>
                      <div style={{ color: '#fbbf24', fontFamily: 'monospace', fontWeight: 700 }}>{booking.utrNumber}</div>
                    </div>
                  )}
                  {bookedOnFormatted && (
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.64rem', fontWeight: 700, textTransform: 'uppercase' }}>Booked On</div>
                      <div style={{ color: '#cbd5e1', fontWeight: 600 }}>{bookedOnFormatted}</div>
                    </div>
                  )}
                </div>

                {/* WhatsApp Group Link Section (Only displayed for paid bookings with valid WhatsApp URL) */}
                {isPaid && validWaUrl && (
                  <div style={{
                    background: 'linear-gradient(135deg, rgba(22, 163, 74, 0.16) 0%, rgba(15, 23, 42, 0.9) 100%)',
                    border: '1.5px solid rgba(34, 197, 94, 0.45)',
                    borderRadius: '12px',
                    padding: '0.75rem 0.9rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.65rem',
                  }}>
                    <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                      <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#4ade80', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
                        WhatsApp Group Invite Link
                      </div>
                      <div style={{
                        fontSize: '0.74rem',
                        color: '#cbd5e1',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        marginTop: '2px',
                      }} title={validWaUrl}>
                        {validWaUrl}
                      </div>
                    </div>

                    <a
                      href={validWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                        color: '#ffffff',
                        borderRadius: '9px',
                        padding: '0.55rem 0.95rem',
                        fontSize: '0.8rem',
                        fontWeight: 900,
                        textDecoration: 'none',
                        boxShadow: '0 4px 14px rgba(34, 197, 94, 0.35)',
                        flexShrink: 0,
                      }}
                    >
                      <MessageCircle size={15} />
                      <span>Join WhatsApp Group</span>
                      <ExternalLink size={13} />
                    </a>
                  </div>
                )}

                {/* Quick Slot Action Buttons (Credentials, Drop Chart, Info) */}
                {isSlot && eventObj?._id && (
                  <div className="cat-slot-actions-row">
                    {isPaid ? (
                      <button
                        type="button"
                        className="cat-slot-action-btn"
                        onClick={() => handleOpenCredentials(eventObj)}
                      >
                        <KeyRound size={14} color="#c084fc" />
                        <span>Room ID/Pass</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="cat-slot-action-btn"
                        onClick={() => navigate(`/droplist/${eventObj._id}?tab=teams`)}
                      >
                        <Users size={14} color="#34d399" />
                        <span>Teams</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="cat-slot-action-btn"
                      onClick={() => navigate(`/droplist/${eventObj._id}`)}
                    >
                      <MapPin size={14} color="#38bdf8" />
                      <span>Drop Chart</span>
                    </button>

                    <button
                      type="button"
                      className="cat-slot-action-btn"
                      onClick={() => handleOpenInfo(eventObj)}
                    >
                      <Info size={14} color="#fbbf24" />
                      <span>Info</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Room Credentials Modal */}
      {credentialsModal && createPortal(
        <div className="credentials-modal-overlay" onClick={() => setCredentialsModal(null)}>
          <div className="credentials-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="credentials-modal-header">
              <div>
                <h2>ROOM <span>CREDENTIALS</span></h2>
                <p className="credentials-modal-sub">{credentialsModal.slot.matchName || 'Match Slot'}</p>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setCredentialsModal(null)}>×</button>
            </div>
            <div className="credentials-modal-body">
              {credentialsModal.loading ? (
                <div className="modal-loading">
                  <div className="spinner" />
                  <p>Fetching room credentials...</p>
                </div>
              ) : credentialsModal.error ? (
                <div className="credentials-locked-state">
                  <h3>Credentials Protected</h3>
                  <p className="locked-message">{credentialsModal.error}</p>
                </div>
              ) : (
                <div className="credentials-unlocked-state">
                  {credentialsModal.data?.message && (
                    <div style={{ marginBottom: '1rem', padding: '0.75rem', background: 'rgba(234, 179, 8, 0.1)', border: '1px solid rgba(234, 179, 8, 0.25)', borderRadius: '8px', color: '#fef08a', fontSize: '0.82rem' }}>
                      {credentialsModal.data.message}
                    </div>
                  )}
                  <div className="credentials-field">
                    <span className="field-label">ROOM ID</span>
                    <div className="field-box">
                      <span className="field-value">{credentialsModal.data?.roomId || 'TBA'}</span>
                      {credentialsModal.data?.roomId && credentialsModal.data.roomId !== 'TBA' && (
                        <button type="button" className="copy-field-btn" onClick={() => copyText(credentialsModal.data.roomId, 'roomId')}>
                          <Copy size={12} /> {copiedField === 'roomId' ? 'COPIED!' : 'COPY'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="credentials-field">
                    <span className="field-label">PASSWORD</span>
                    <div className="field-box">
                      <span className="field-value">{credentialsModal.data?.roomPassword || 'TBA'}</span>
                      {credentialsModal.data?.roomPassword && credentialsModal.data.roomPassword !== 'TBA' && (
                        <button type="button" className="copy-field-btn" onClick={() => copyText(credentialsModal.data.roomPassword, 'roomPassword')}>
                          <Copy size={12} /> {copiedField === 'roomPassword' ? 'COPIED!' : 'COPY'}
                        </button>
                      )}
                    </div>
                  </div>
                  {credentialsModal.data?.note && (
                    <div style={{ marginTop: '1rem', padding: '0.75rem', background: 'rgba(255,255,255,0.04)', borderRadius: '8px', fontSize: '0.82rem', color: '#cbd5e1' }}>
                      {credentialsModal.data.note}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="credentials-modal-footer">
              <button type="button" className="modal-done-btn" onClick={() => setCredentialsModal(null)}>CLOSE</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Dynamic Slot Info Modal */}
      {infoModal && createPortal(
        <div
          className="rules-modal-overlay fade-in"
          onClick={() => setInfoModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(4, 2, 10, 0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'linear-gradient(135deg, rgba(22, 14, 44, 0.98) 0%, rgba(11, 8, 24, 0.99) 100%)',
              border: '1.5px solid rgba(168, 85, 247, 0.45)',
              borderRadius: '16px',
              maxWidth: '460px',
              width: '100%',
              padding: '1.25rem',
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.7)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', paddingBottom: '0.65rem', borderBottom: '1px solid rgba(168, 85, 247, 0.22)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Info size={19} color="#c084fc" />
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#fff' }}>
                    {infoModal.slot?.matchName || 'Slot Information'}
                  </h3>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                    {formatMatchDateDisplay(infoModal.slot)} • {infoModal.slot?.lobby || 'LOBBY 1'}
                  </span>
                </div>
              </div>
              <button type="button" onClick={() => setInfoModal(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={19} />
              </button>
            </div>

            {infoModal.loading ? (
              <div style={{ textAlign: 'center', padding: '1.5rem 0', color: '#c084fc' }}>Loading slot info...</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{
                  background: 'rgba(139, 92, 246, 0.1)',
                  border: '1px solid rgba(168, 85, 247, 0.35)',
                  borderRadius: '12px',
                  padding: '0.9rem',
                }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#c084fc', letterSpacing: '0.5px', textTransform: 'uppercase', marginBottom: '0.4rem' }}>
                    Slot Information &amp; Instructions
                  </div>
                  <p style={{ margin: 0, color: '#f1f5f9', fontSize: '0.84rem', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                    {(infoModal.slot?.info && infoModal.slot.info.trim()) ||
                      (infoModal.slot?.description && infoModal.slot.description.trim()) ||
                      'No additional information provided by admin for this slot.'}
                  </p>
                </div>

                {infoModal.slot?.rules && infoModal.slot.rules.trim() && (
                  <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: '10px', padding: '0.75rem', fontSize: '0.78rem', color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
                    <strong style={{ color: '#fbbf24', display: 'block', marginBottom: '0.25rem' }}>Rules:</strong>
                    {infoModal.slot.rules}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
