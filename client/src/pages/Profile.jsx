import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import paymentQR from '../assets/payment_qr.png';
import WithdrawalSuccessModal from '../components/WithdrawalSuccessModal';
import { compressImage } from '../utils/imageCompressor';
import { OFFICIAL_DROP_MAPS, getMapDropOptions, normalizeTeamDropLocations } from '../utils/dropPresets';
import {
  User,
  Shield,
  Phone,
  MapPin,
  Camera,
  History,
  LogOut,
  Save,
  CheckCircle,
  AlertCircle,
  PlusCircle,
  ArrowUpRight,
  CreditCard,
  SendHorizontal,
  X,
  Copy,
  Check,
  ArrowLeft,
  Clock,
  Plus,
  Edit2,
  Trash2,
  Users,
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

function DropLocationField({ mapName, badgeClass, value, onChange }) {
  const listId = `profile-drop-list-${mapName.toLowerCase()}`;
  const suggestions = getMapDropOptions(mapName);
  return (
    <div className="drop-field-item">
      <div className={`drop-map-badge ${badgeClass}`}>{mapName}</div>
      <div className="drop-field-controls">
        <input
          type="text"
          list={listId}
          className="drop-location-input"
          placeholder={`Enter ${mapName} drop location...`}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
        />
        <datalist id={listId}>
          {suggestions.map((loc) => (
            <option key={loc} value={loc} />
          ))}
        </datalist>
      </div>
    </div>
  );
}

function Profile() {
  const [activeTab, setActiveTab] = useState('details'); // 'details' | 'transactions' | 'logout'
  const [profileData, setProfileData] = useState({
    name: '',
    teamName: '',
    phone: '',
    teamLogo: '',
    whatsappNumber: '',
    erangelDrop: '',
    rondoDrop: '',
    miramarDrop: '',
    sanhokDrop: '',
    vikendiDrop: '',
    walletBalance: 0,
    registrationNumber: '',
  });

  const [transactions, setTransactions] = useState([]);
  const [teams, setTeams] = useState([]);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);
  const [teamForm, setTeamForm] = useState({
    teamName: '',
    teamLogo: '',
    number: '',
    dropLocations: { erangel: '', miramar: '', rondo: '', sanhok: '', vikendi: '' },
  });
  const [teamSaving, setTeamSaving] = useState(false);
  const [teamModalError, setTeamModalError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoPreview, setLogoPreview] = useState('');
  const [notification, setNotification] = useState(null);

  // Modals for Add Money & Withdraw
  const [showAddModal, setShowAddModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [addAmount, setAddAmount] = useState('100');
  const [withdrawAmount, setWithdrawAmount] = useState('50');
  const [upiId, setUpiId] = useState('');
  const [withdrawNotes, setWithdrawNotes] = useState('');
  const [processing, setProcessing] = useState(false);
  const [showWithdrawalSuccessModal, setShowWithdrawalSuccessModal] = useState(false);
  const [withdrawalSuccessData, setWithdrawalSuccessData] = useState(null);

  // WinZO-style Deposit flow state
  const [depositStep, setDepositStep] = useState(1); // 1: Select Amount, 2: Pay & Enter UTR, 3: Success Pending Verification
  const [depositTxn, setDepositTxn] = useState(null);
  const [depositUtr, setDepositUtr] = useState('');
  const [depositError, setDepositError] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  const navigate = useNavigate();

  const getUserInfo = useCallback(() => {
    try {
      return JSON.parse(localStorage.getItem('userInfo') || 'null');
    } catch {
      return null;
    }
  }, []);

  // Fetch profile and transactions
  const fetchProfileData = useCallback(async () => {
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) {
      navigate('/user/login');
      return;
    }

    try {
      const config = { headers: { Authorization: `Bearer ${currentUsr.token}` } };
      const [profileRes, txnsRes, walletRes, teamsRes] = await Promise.all([
        axios.get(`${API_URL}/api/users/profile`, config),
        axios.get(`${API_URL}/api/wallet/transactions`, config).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/api/wallet/balance`, config).catch(() => ({ data: { balance: 0 } })),
        axios.get(`${API_URL}/api/teams/my`, config).catch(() => ({ data: [] })),
      ]);

      const data = profileRes.data;
      const currentBalance = walletRes.data?.balance ?? data.walletBalance ?? 0;

      setProfileData((prev) => ({
        ...prev,
        name: data.name || '',
        teamName: data.teamName || '',
        phone: data.phone || '',
        teamLogo: data.teamLogo || '',
        whatsappNumber: data.whatsappNumber || '',
        erangelDrop: data.erangelDrop || '',
        rondoDrop: data.rondoDrop || '',
        miramarDrop: data.miramarDrop || '',
        sanhokDrop: data.sanhokDrop || '',
        vikendiDrop: data.vikendiDrop || '',
        walletBalance: currentBalance,
        registrationNumber: data.registrationNumber || '',
      }));
      if (currentUsr && (currentUsr.name !== (data.name || '') || currentUsr.teamName !== (data.teamName || ''))) {
        try {
          localStorage.setItem('userInfo', JSON.stringify({
            ...currentUsr,
            name: data.name || '',
            teamName: data.teamName || currentUsr.teamName || '',
            registrationNumber: data.registrationNumber || currentUsr.registrationNumber,
          }));
          window.dispatchEvent(new Event('userInfoUpdated'));
        } catch {
          // ignore storage sync errors
        }
      }
      setLogoPreview(data.teamLogo || '');
      setTransactions(txnsRes.data || []);
      setTeams(Array.isArray(teamsRes.data) ? teamsRes.data : []);
    } catch (err) {
      console.error('Error fetching profile:', err);
      if (err.response?.status === 401) {
        localStorage.removeItem('userInfo');
        navigate('/user/login');
      }
    } finally {
      setLoading(false);
    }
  }, [getUserInfo, navigate]);

  useEffect(() => {
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) {
      navigate('/user/login', { replace: true, state: { from: '/profile', message: 'Please sign in to access your profile and wallet.' } });
    } else {
      fetchProfileData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-dismiss notification
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  // Handle Logo file select and base64 convert
  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setNotification({ type: 'error', message: 'Please select a valid image file (PNG, JPG, WEBP)' });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setNotification({ type: 'error', message: 'Logo file size must be less than 5MB' });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setLogoPreview(reader.result);
      setProfileData((prev) => ({ ...prev, teamLogo: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  // Multi-team handlers
  const handleOpenTeamModal = (team = null) => {
    setTeamModalError('');
    if (team) {
      const normalizedMapDrops = normalizeTeamDropLocations(team);
      const legacyDropStr = team.drops != null ? String(team.drops).trim() : '';
      const hasAnyMapDrop = Object.values(normalizedMapDrops).some(Boolean);
      if (!hasAnyMapDrop && legacyDropStr && legacyDropStr !== '0') {
        normalizedMapDrops.erangel = legacyDropStr;
      }
      setEditingTeam(team);
      setTeamForm({
        teamName: team.teamName || '',
        teamLogo: team.teamLogo || '',
        number: team.number || '',
        dropLocations: normalizedMapDrops,
      });
    } else {
      setEditingTeam(null);
      setTeamForm({
        teamName: '',
        teamLogo: '',
        number: profileData.whatsappNumber || profileData.phone || '',
        dropLocations: { erangel: '', miramar: '', rondo: '', sanhok: '', vikendi: '' },
      });
    }
    setShowTeamModal(true);
  };

  const handleTeamLogoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setTeamModalError('Please select a valid image file (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setTeamModalError('Logo image size must be less than 5MB.');
      return;
    }
    try {
      const compressed = await compressImage(file, 512, 512, 0.85);
      const reader = new FileReader();
      reader.onloadend = () => {
        setTeamForm((prev) => ({ ...prev, teamLogo: reader.result }));
      };
      reader.readAsDataURL(compressed);
    } catch {
      const reader = new FileReader();
      reader.onloadend = () => {
        setTeamForm((prev) => ({ ...prev, teamLogo: reader.result }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveTeam = async (e) => {
    e.preventDefault();
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) {
      navigate('/user/login');
      return;
    }

    const trimmedName = (teamForm.teamName || '').trim();
    const trimmedNumber = (teamForm.number || '').trim();
    const dl = teamForm.dropLocations || {};
    const cleanedDropLocations = {
      erangel: (dl.erangel || '').trim(),
      miramar: (dl.miramar || '').trim(),
      rondo: (dl.rondo || '').trim(),
      sanhok: (dl.sanhok || '').trim(),
      vikendi: (dl.vikendi || '').trim(),
    };
    const summaryDrops = OFFICIAL_DROP_MAPS
      .map((m) => cleanedDropLocations[m.key])
      .filter(Boolean)
      .join(', ');

    if (!trimmedName) {
      setTeamModalError('Team Name is required.');
      return;
    }
    if (!trimmedNumber) {
      setTeamModalError('Team Number is required.');
      return;
    }

    setTeamModalError('');
    setTeamSaving(true);
    try {
      const config = { headers: { Authorization: `Bearer ${currentUsr.token}` } };
      const payload = {
        teamName: trimmedName,
        teamLogo: teamForm.teamLogo || '',
        number: trimmedNumber,
        dropLocations: cleanedDropLocations,
        drops: summaryDrops,
      };

      if (editingTeam) {
        await axios.put(`${API_URL}/api/teams/${editingTeam._id}`, payload, config);
        setNotification({ type: 'success', message: `Team "${trimmedName}" updated successfully!` });
      } else {
        await axios.post(`${API_URL}/api/teams`, payload, config);
        setNotification({ type: 'success', message: `Team "${trimmedName}" created successfully!` });
      }

      setShowTeamModal(false);
      await fetchProfileData();
    } catch (err) {
      setTeamModalError(err.response?.data?.message || 'Failed to save team details.');
    } finally {
      setTeamSaving(false);
    }
  };

  const handleDeleteTeam = async (team) => {
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) return;
    if (!window.confirm(`Are you sure you want to delete team "${team.teamName}"?`)) return;

    try {
      await axios.delete(`${API_URL}/api/teams/${team._id}`, {
        headers: { Authorization: `Bearer ${currentUsr.token}` },
      });
      setTeams((prev) => prev.filter((t) => t._id !== team._id));
      setNotification({ type: 'success', message: `Team "${team.teamName}" removed.` });
    } catch (err) {
      setNotification({ type: 'error', message: err.response?.data?.message || 'Failed to delete team.' });
    }
  };

  // Save Team Details & Drops
  const handleSaveDetails = async (e) => {
    e.preventDefault();
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) {
      navigate('/user/login');
      return;
    }

    const nameTrimmed = (profileData.name || '').trim();
    const teamNameTrimmed = (profileData.teamName || '').trim();
    if (!teamNameTrimmed) {
      setNotification({ type: 'error', message: 'Team name cannot be empty' });
      return;
    }

    const waRaw = (profileData.whatsappNumber || '').trim();
    if (waRaw) {
      if (/whatsapp\.com|wa\.me/i.test(waRaw)) {
        setNotification({
          type: 'error',
          message: 'Please enter your 10-digit WhatsApp phone number, not a group invite link.',
        });
        return;
      }
      const waDigits = waRaw.replace(/\D/g, '');
      if (waDigits.length < 10 || waDigits.length > 15) {
        setNotification({
          type: 'error',
          message: 'Please enter a valid 10-digit WhatsApp number (e.g. 9876543210 or +91 9876543210)',
        });
        return;
      }
    }

    setSaving(true);
    try {
      const { data } = await axios.put(
        `${API_URL}/api/users/profile`,
        {
          name: nameTrimmed,
          teamName: teamNameTrimmed,
          teamLogo: profileData.teamLogo || '',
          whatsappNumber: waRaw,
          erangelDrop: (profileData.erangelDrop || '').trim(),
          rondoDrop: (profileData.rondoDrop || '').trim(),
          miramarDrop: (profileData.miramarDrop || '').trim(),
          sanhokDrop: (profileData.sanhokDrop || '').trim(),
          vikendiDrop: (profileData.vikendiDrop || '').trim(),
        },
        { headers: { Authorization: `Bearer ${currentUsr.token}` } }
      );

      const updatedUserInfo = {
        ...currentUsr,
        name: data.user?.name ?? nameTrimmed,
        teamName: data.user?.teamName || teamNameTrimmed,
      };
      localStorage.setItem('userInfo', JSON.stringify(updatedUserInfo));
      window.dispatchEvent(new Event('userInfoUpdated'));

      if (data.user) {
        setProfileData(prev => ({
          ...prev,
          name: data.user.name ?? prev.name,
          teamName: data.user.teamName ?? prev.teamName,
          teamLogo: data.user.teamLogo ?? prev.teamLogo,
          whatsappNumber: data.user.whatsappNumber ?? prev.whatsappNumber,
          erangelDrop: data.user.erangelDrop ?? prev.erangelDrop,
          rondoDrop: data.user.rondoDrop ?? prev.rondoDrop,
          miramarDrop: data.user.miramarDrop ?? prev.miramarDrop,
          sanhokDrop: data.user.sanhokDrop ?? prev.sanhokDrop,
          vikendiDrop: data.user.vikendiDrop ?? prev.vikendiDrop,
        }));
      }
      await fetchProfileData();

      setNotification({
        type: 'success',
        message: 'Team Details & Drop Locations updated successfully!',
      });
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.response?.data?.message || 'Failed to save profile changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  // Step 1: Initiate Deposit (WinZO-style: creates order with dynamic UPI QR & DeepLink)
  // Step 1: Initiate Deposit (WinZO-style: creates order with dynamic UPI QR & DeepLink)
  const handleInitiateDeposit = async (e) => {
    e.preventDefault();
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) {
      navigate('/user/login');
      return;
    }

    const amountNum = Number(addAmount);
    if (!amountNum || amountNum < 10) {
      setDepositError('Minimum deposit amount is ₹10');
      return;
    }

    setDepositError('');
    setProcessing(true);
    try {
      const { data } = await axios.post(
        `${API_URL}/api/wallet/deposit/initiate`,
        { amount: amountNum },
        { headers: { Authorization: `Bearer ${currentUsr.token}` } }
      );

      setDepositTxn(data);
      setDepositStep(2);
    } catch (err) {
      setDepositError(err.response?.data?.message || 'Failed to initiate deposit. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  // Step 2: Submit UTR number for admin verification (No free money credited!)
  const handleSubmitDepositUtr = async (e) => {
    e.preventDefault();
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) {
      navigate('/user/login');
      return;
    }

    const cleanUtr = depositUtr.trim();
    if (!cleanUtr) {
      setDepositError('Please enter your 12-digit UPI Transaction ID (UTR number).');
      return;
    }
    if (cleanUtr.length < 6) {
      setDepositError('Transaction ID (UTR) must be at least 6 characters.');
      return;
    }

    setDepositError('');
    setProcessing(true);
    try {
      await axios.post(
        `${API_URL}/api/wallet/deposit/submit-utr`,
        {
          transactionId: depositTxn?.transactionId,
          utrNumber: cleanUtr,
          amount: Number(addAmount),
        },
        { headers: { Authorization: `Bearer ${currentUsr.token}` } }
      );

      setDepositStep(3);
      fetchProfileData();
    } catch (err) {
      setDepositError(err.response?.data?.message || 'Failed to submit payment proof. Please check your UTR.');
    } finally {
      setProcessing(false);
    }
  };

  const handleCloseAddModal = () => {
    setShowAddModal(false);
    setDepositStep(1);
    setDepositUtr('');
    setDepositError('');
    setDepositTxn(null);
    setAddAmount('100');
  };

  const copyDepositUpiId = () => {
    const upi = depositTxn?.upiId || 'Q264921089@ybl';
    navigator.clipboard.writeText(upi).then(() => {
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    });
  };

  // Withdraw
  const handleWithdraw = async (e) => {
    e.preventDefault();
    const currentUsr = getUserInfo();
    if (!currentUsr || !currentUsr.token) {
      navigate('/user/login');
      return;
    }

    const amountNum = Number(withdrawAmount);
    if (!amountNum || amountNum < 50) {
      setNotification({ type: 'error', message: 'Minimum withdrawal amount is ₹50' });
      return;
    }
    if (amountNum > profileData.walletBalance) {
      setNotification({
        type: 'error',
        message: `Insufficient balance. Available: ₹${profileData.walletBalance}.`,
      });
      return;
    }
    if (!upiId || !upiId.trim()) {
      setNotification({ type: 'error', message: 'Please enter your UPI ID' });
      return;
    }

    setProcessing(true);
    try {
      const { data } = await axios.post(
        `${API_URL}/api/wallet/withdraw`,
        { amount: amountNum, upiId: upiId.trim(), notes: withdrawNotes },
        { headers: { Authorization: `Bearer ${currentUsr.token}` } }
      );

      setProfileData((prev) => ({
        ...prev,
        walletBalance: data.balance ?? (prev.walletBalance - amountNum),
      }));
      setShowWithdrawModal(false);
      setWithdrawalSuccessData({
        amount: amountNum,
        upiId: upiId.trim(),
        transactionId: data?.transaction?.transactionId || `WAL_WTH_${Date.now()}`,
      });
      setShowWithdrawalSuccessModal(true);
      setWithdrawAmount('50');
      setUpiId('');
      setWithdrawNotes('');
      fetchProfileData();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.response?.data?.message || 'Withdrawal request failed.',
      });
    } finally {
      setProcessing(false);
    }
  };

  // Logout
  const handleLogout = () => {
    localStorage.removeItem('userInfo');
    window.location.href = '/user/login';
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'success':
        return <span className="wallet-badge badge-success">✓ Success</span>;
      case 'pending':
        return <span className="wallet-badge badge-pending">⏳ Pending</span>;
      case 'pending_verification':
        return (
          <span
            className="wallet-badge"
            style={{
              background: 'rgba(234, 179, 8, 0.15)',
              color: '#fbbf24',
              border: '1px solid rgba(234, 179, 8, 0.35)',
            }}
          >
            ⏳ Pending Verify
          </span>
        );
      case 'failed':
      case 'rejected':
        return <span className="wallet-badge badge-failed">✗ Rejected</span>;
      default:
        return <span className="wallet-badge">{status}</span>;
    }
  };

  const getTypeLabel = (type) => {
    switch (type) {
      case 'add_balance':
        return { label: 'Deposit', sign: '+', color: '#10b981' };
      case 'withdrawal':
        return { label: 'Withdrawal', sign: '-', color: '#ef4444' };
      case 'payment':
        return { label: 'Slot Booking', sign: '-', color: '#f59e0b' };
      case 'refund':
        return { label: 'Refund', sign: '+', color: '#8b5cf6' };
      case 'admin_adjustment':
        return { label: 'Admin Adjustment', sign: '±', color: '#38bdf8' };
      default:
        return { label: type, sign: '', color: 'inherit' };
    }
  };

  if (loading) {
    return (
      <div className="profile-page loading" style={{ padding: '6rem 1rem', textAlign: 'center' }}>
        <div className="spinner"></div>
        <p>Loading your Profile...</p>
      </div>
    );
  }

  return (
    <div className="profile-page fade-in">
      {/* Toast Notification */}
      {notification && (
        <div className={`slot-toast-alert ${notification.type === 'success' ? 'toast-success' : 'toast-error'}`}>
          <div className="toast-icon">
            {notification.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          </div>
          <span className="toast-text">{notification.message}</span>
          <button className="toast-close-btn" onClick={() => setNotification(null)}>×</button>
        </div>
      )}

      {/* Profile Banner / Header */}
      <div className="profile-header-banner">
        <div className="profile-header-content">
          <div className="profile-avatar-wrap">
            {logoPreview ? (
              <img src={logoPreview} alt="Team Logo" className="profile-avatar-img" />
            ) : (
              <div className="profile-avatar-placeholder">
                <Shield size={36} />
              </div>
            )}
            <label htmlFor="logo-file-input" className="profile-avatar-change-btn" title="Upload Team Logo">
              <Camera size={14} />
              <input
                id="logo-file-input"
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleLogoUpload}
              />
            </label>
          </div>

          <div className="profile-header-info">
            <div className="profile-team-title-row">
              <h1>{profileData.name || profileData.teamName || 'Your Profile'}</h1>
              {profileData.registrationNumber && (
                <span className="profile-rising-id">ID: #{profileData.registrationNumber}</span>
              )}
            </div>
            <p className="profile-phone-text">
              <Phone size={13} style={{ display: 'inline', marginRight: '4px' }} />
              {profileData.phone ? (profileData.phone.length === 10 ? `+91 ${profileData.phone}` : profileData.phone) : 'No phone linked'}
              {profileData.name && profileData.teamName ? ` • ${profileData.teamName}` : ''}
            </p>
          </div>

          <div className="profile-header-wallet">
            <span className="wallet-badge-label">Wallet Balance</span>
            <span className="wallet-balance-amount">₹{Number(profileData.walletBalance).toFixed(2)}</span>
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="action-btn"
                style={{ padding: '0.4rem 0.8rem', fontSize: '0.78rem' }}
                onClick={() => setShowAddModal(true)}
              >
                <PlusCircle size={14} style={{ marginRight: '4px' }} />
                Add Money
              </button>
              <button
                type="button"
                className="tab-btn"
                style={{ padding: '0.4rem 0.8rem', fontSize: '0.78rem' }}
                onClick={() => setShowWithdrawModal(true)}
              >
                <ArrowUpRight size={14} style={{ marginRight: '4px' }} />
                Withdraw
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Main Options / Tabs */}
      <div className="profile-navigation-tabs">
        <button
          type="button"
          className={`profile-nav-tab ${activeTab === 'details' ? 'active' : ''}`}
          onClick={() => setActiveTab('details')}
        >
          <User size={18} />
          <span>Details</span>
        </button>
        <button
          type="button"
          className={`profile-nav-tab ${activeTab === 'transactions' ? 'active' : ''}`}
          onClick={() => setActiveTab('transactions')}
        >
          <History size={18} />
          <span>Transactions</span>
        </button>
        <button
          type="button"
          className={`profile-nav-tab ${activeTab === 'logout' ? 'active' : ''}`}
          onClick={() => setActiveTab('logout')}
        >
          <LogOut size={18} />
          <span>Logout</span>
        </button>
      </div>

      {/* ── TAB 1: DETAILS ── */}
      {activeTab === 'details' && (
        <div className="profile-tab-content fade-in">
          {/* ── MY TEAMS (Multiple Team Creation & Management) ── */}
          <div className="profile-form-section" style={{ marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
              <div className="section-title-wrap" style={{ marginBottom: 0 }}>
                <Users size={20} className="section-icon" />
                <h3>My Teams ({teams.length})</h3>
              </div>
              <button
                type="button"
                className="action-btn"
                onClick={() => handleOpenTeamModal(null)}
                style={{ padding: '0.5rem 0.95rem', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Plus size={16} />
                <span>Create Team</span>
              </button>
            </div>

            {teams.length === 0 ? (
              <div style={{
                textAlign: 'center',
                padding: '1.75rem 1rem',
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px dashed rgba(139, 92, 246, 0.35)',
                borderRadius: '12px',
              }}>
                <Shield size={32} style={{ color: '#c084fc', margin: '0 auto 0.6rem', opacity: 0.7 }} />
                <p style={{ margin: '0 0 0.75rem', color: '#94a3b8', fontSize: '0.84rem' }}>
                  No teams created yet. Create your first team or add multiple rosters under your account.
                </p>
                <button
                  type="button"
                  className="action-btn"
                  onClick={() => handleOpenTeamModal(null)}
                  style={{ padding: '0.45rem 1rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Plus size={15} /> Create Your First Team
                </button>
              </div>
            ) : (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                gap: '0.85rem',
              }}>
                {teams.map((team) => (
                  <div
                    key={team._id}
                    style={{
                      background: 'linear-gradient(135deg, rgba(18, 14, 38, 0.95) 0%, rgba(12, 9, 28, 0.98) 100%)',
                      border: '1px solid rgba(139, 92, 246, 0.28)',
                      borderRadius: '12px',
                      padding: '0.9rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        background: 'rgba(124, 58, 237, 0.18)',
                        border: '1px solid rgba(168, 85, 247, 0.4)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}>
                        {team.teamLogo ? (
                          <img
                            src={team.teamLogo}
                            alt={team.teamName}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <span style={{ color: '#c084fc', fontWeight: 900, fontSize: '0.95rem' }}>
                            {(team.teamName || 'TM').slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#ffffff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {team.teamName}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginTop: '2px' }}>
                          <Phone size={11} style={{ display: 'inline', marginRight: '4px' }} />
                          {team.number}
                        </div>
                      </div>
                    </div>

                    {(() => {
                      const mapDrops = normalizeTeamDropLocations(team);
                      const filledMaps = OFFICIAL_DROP_MAPS.filter((m) => Boolean(mapDrops[m.key]));
                      const fallbackStr = team.drops && String(team.drops).trim() && String(team.drops).trim() !== '0'
                        ? String(team.drops).trim()
                        : '';
                      return (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                          {filledMaps.length > 0 ? (
                            filledMaps.map((m) => (
                              <span
                                key={m.key}
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  background: 'rgba(139, 92, 246, 0.14)',
                                  border: '1px solid rgba(139, 92, 246, 0.3)',
                                  color: '#e2e8f0',
                                }}
                              >
                                <strong style={{ color: m.color }}>{m.shortLabel}:</strong> {mapDrops[m.key]}
                              </span>
                            ))
                          ) : (
                            <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                              Drops: {fallbackStr || 'Not set'}
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    <div style={{ display: 'flex', gap: '0.5rem', borderTop: '1px solid rgba(139, 92, 246, 0.15)', paddingTop: '0.6rem' }}>
                      <button
                        type="button"
                        onClick={() => handleOpenTeamModal(team)}
                        style={{
                          flex: 1,
                          background: 'rgba(124, 58, 237, 0.18)',
                          border: '1px solid rgba(139, 92, 246, 0.4)',
                          borderRadius: '8px',
                          padding: '0.4rem 0.65rem',
                          color: '#c4b5fd',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px',
                        }}
                      >
                        <Edit2 size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTeam(team)}
                        style={{
                          background: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(239, 68, 68, 0.35)',
                          borderRadius: '8px',
                          padding: '0.4rem 0.7rem',
                          color: '#f87171',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px',
                        }}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleSaveDetails} className="profile-details-form profile-form-section">
            {/* Team Details Section */}
            <div className="profile-form-block">
              <div className="section-title-wrap">
                <Shield size={20} className="section-icon" />
                <h3>Team Details</h3>
              </div>

              <div className="profile-fields-grid">
                <div className="form-group">
                  <label htmlFor="profileUserName">User Name</label>
                  <input
                    id="profileUserName"
                    type="text"
                    placeholder="Enter your name"
                    value={profileData.name || ''}
                    onChange={(e) => setProfileData(prev => ({ ...prev, name: e.target.value }))}
                    autoComplete="name"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="teamName">Team Name</label>
                  <input
                    id="teamName"
                    type="text"
                    placeholder="Enter official team name"
                    value={profileData.teamName || ''}
                    onChange={(e) => setProfileData(prev => ({ ...prev, teamName: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <label htmlFor="whatsappNumber" style={{ margin: 0 }}>WhatsApp Number</label>
                    {profileData.phone && (
                      <button
                        type="button"
                        className="use-phone-chip-btn"
                        onClick={() => {
                          const clean = String(profileData.phone || '').replace(/\D/g, '').slice(-10);
                          if (clean) {
                            setProfileData(prev => ({
                              ...prev,
                              whatsappNumber: `+91 ${clean}`
                            }));
                          }
                        }}
                        title="Use your registered login phone number for WhatsApp"
                      >
                        ⚡ Use Account Phone ({String(profileData.phone || '').replace(/\D/g, '').slice(-10)})
                      </button>
                    )}
                  </div>
                  <input
                    id="whatsappNumber"
                    type="tel"
                    placeholder="Enter 10-digit number (e.g. 9876543210)"
                    value={profileData.whatsappNumber || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProfileData(prev => ({ ...prev, whatsappNumber: val }));
                    }}
                    autoComplete="tel"
                  />
                  <span className="profile-input-hint">
                    Used by scrim hosts to send match lobby invites and updates.
                  </span>
                </div>
              </div>
            </div>

            {/* Divider between sections in the single form */}
            <div className="profile-form-divider" />

            {/* Map Drops Section */}
            <div className="profile-form-block">
              <div className="section-title-wrap">
                <MapPin size={20} className="section-icon" />
                <h3>Drop Locations</h3>
              </div>
              <p className="section-subtitle">
                Specify your team&apos;s preferred drop location for official BGMI maps to prevent lobby drop clashes.
              </p>

              <div className="drops-fields-grid">
                <DropLocationField
                  mapName="Erangel"
                  badgeClass="map-erangel"
                  value={profileData.erangelDrop}
                  onChange={(val) => setProfileData((prev) => ({ ...prev, erangelDrop: val }))}
                />

                <DropLocationField
                  mapName="Miramar"
                  badgeClass="map-miramar"
                  value={profileData.miramarDrop}
                  onChange={(val) => setProfileData((prev) => ({ ...prev, miramarDrop: val }))}
                />

                <DropLocationField
                  mapName="Rondo"
                  badgeClass="map-rondo"
                  value={profileData.rondoDrop}
                  onChange={(val) => setProfileData((prev) => ({ ...prev, rondoDrop: val }))}
                />

                <DropLocationField
                  mapName="Sanhok"
                  badgeClass="map-erangel"
                  value={profileData.sanhokDrop}
                  onChange={(val) => setProfileData((prev) => ({ ...prev, sanhokDrop: val }))}
                />

                <DropLocationField
                  mapName="Vikendi"
                  badgeClass="map-rondo"
                  value={profileData.vikendiDrop}
                  onChange={(val) => setProfileData((prev) => ({ ...prev, vikendiDrop: val }))}
                />
              </div>
            </div>

            {/* Submit button row inside the form */}
            <div className="profile-submit-row">
              <button type="submit" className="action-btn" disabled={saving}>
                <Save size={18} />
                {saving ? 'Saving Details...' : 'Save Profile Details'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── TAB 2: TRANSACTIONS ── */}
      {activeTab === 'transactions' && (
        <div className="profile-tab-content fade-in">
          <div className="profile-form-section">
            <div className="section-title-wrap">
              <History size={20} className="section-icon" />
              <h3>Transaction History</h3>
            </div>

            {transactions.length === 0 ? (
              <div className="empty-state" style={{ padding: '3rem 0', textAlign: 'center' }}>
                <History size={48} style={{ color: 'var(--text-muted)', margin: '0 auto 1rem' }} />
                <h3>No Transactions Found</h3>
                <p>You haven&apos;t made any wallet deposits, slot payments, or withdrawals yet.</p>
              </div>
            ) : (
              <>
                <div className="profile-table-wrapper">
                <table className="profile-txns-table">
                  <thead>
                    <tr>
                      <th>Txn ID</th>
                      <th>Date &amp; Time</th>
                      <th>Type</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Details / Item</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((txn) => {
                      const typeInfo = getTypeLabel(txn.type);
                      const formattedDate = new Date(txn.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      });

                      return (
                        <tr key={txn._id}>
                          <td>
                            <code className="txn-id-code">{txn.transactionId}</code>
                          </td>
                          <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            {formattedDate}
                          </td>
                          <td>
                            <span className="txn-type-label" style={{ color: typeInfo.color }}>
                              {typeInfo.label}
                            </span>
                          </td>
                          <td style={{ fontWeight: '700', color: typeInfo.color }}>
                            {typeInfo.sign}₹{txn.amount}
                          </td>
                          <td>{getStatusBadge(txn.status)}</td>
                          <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            <div>{txn.relatedItem || (txn.upiId ? `UPI: ${txn.upiId}` : txn.notes || '-')}</div>
                            {txn.utrNumber && (
                              <div style={{ color: '#fbbf24', fontSize: '0.74rem', fontFamily: 'monospace', marginTop: '2px' }}>
                                UTR: {txn.utrNumber}
                              </div>
                            )}
                            {txn.rejectionReason && (
                              <div style={{ color: '#f87171', fontSize: '0.72rem', marginTop: '2px' }}>
                                Reason: {txn.rejectionReason}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile View Transaction Cards (Zero horizontal overflow) */}
              <div className="mobile-txns-list">
                {transactions.map((txn) => {
                  const typeInfo = getTypeLabel(txn.type);
                  const formattedDate = new Date(txn.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div key={txn._id} className="mobile-txn-card">
                      <div className="mobile-txn-left">
                        <span className="mobile-txn-type" style={{ color: typeInfo.color }}>
                          {typeInfo.label}
                        </span>
                        <span className="mobile-txn-date">{formattedDate}</span>
                        <code style={{ fontSize: '0.68rem', color: '#94a3b8', marginTop: '2px' }}>
                          {txn.transactionId}
                        </code>
                        {txn.utrNumber && (
                          <span style={{ fontSize: '0.68rem', color: '#fbbf24', marginTop: '2px' }}>
                            UTR: {txn.utrNumber}
                          </span>
                        )}
                        {txn.rejectionReason && (
                          <span style={{ fontSize: '0.68rem', color: '#f87171', marginTop: '2px' }}>
                            Reason: {txn.rejectionReason}
                          </span>
                        )}
                      </div>
                      <div className="mobile-txn-right">
                        <span className="mobile-txn-amount" style={{ color: typeInfo.color }}>
                          {typeInfo.sign}₹{txn.amount}
                        </span>
                        <div style={{ marginTop: '4px' }}>
                          {getStatusBadge(txn.status)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          </div>
        </div>
      )}

      {/* ── TAB 3: LOGOUT ── */}
      {activeTab === 'logout' && (
        <div className="profile-tab-content fade-in">
          <div className="profile-logout-card">
            <div className="logout-icon-bubble">
              <LogOut size={32} />
            </div>
            <h2>Log Out of Rising Esports</h2>
            <p>
              Are you sure you want to log out? You will need to log back in with your phone number and password to book slots and manage your wallet.
            </p>

            <div className="logout-confirm-actions">
              <button
                type="button"
                className="action-btn logout-danger-btn"
                onClick={handleLogout}
              >
                Yes, Sign Out
              </button>
              <button
                type="button"
                className="tab-btn"
                onClick={() => setActiveTab('details')}
              >
                Cancel &amp; Stay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: ADD MONEY (WinZO Style) ── */}
      {showAddModal && (
        <div className="modal-overlay fade-in" onClick={handleCloseAddModal}>
          <div className="modal-content wallet-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <CreditCard size={20} style={{ color: 'var(--purple-light)' }} />
                <h3>
                  {depositStep === 1 ? 'Add Cash to Wallet' : depositStep === 2 ? `Pay ₹${addAmount}` : 'Deposit Submitted'}
                </h3>
              </div>
              <button className="modal-close-btn" onClick={handleCloseAddModal}>
                <X size={18} />
              </button>
            </div>

            {/* STEP 1: SELECT AMOUNT */}
            {depositStep === 1 && (
              <form onSubmit={handleInitiateDeposit} className="wallet-modal-form">
                <div style={{ background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.2)', borderRadius: '10px', padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.8rem', color: '#c4b5fd', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Shield size={16} />
                  <span>100% Safe &amp; Verified UPI Deposit</span>
                </div>

                <div className="form-group">
                  <label>Deposit Amount (₹)</label>
                  <div className="wallet-input-wrap">
                    <span className="wallet-input-prefix">₹</span>
                    <input
                      type="number"
                      min="10"
                      placeholder="e.g. 100"
                      value={addAmount}
                      onChange={(e) => { setAddAmount(e.target.value); setDepositError(''); }}
                      required
                      autoFocus
                    />
                  </div>
                  {depositError && (
                    <p style={{ color: '#f87171', fontSize: '0.78rem', marginTop: '0.4rem' }}>{depositError}</p>
                  )}
                </div>

                <div className="wallet-quick-amounts">
                  {[50, 100, 200, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={`quick-amt-btn ${Number(addAmount) === amt ? 'active' : ''}`}
                      onClick={() => { setAddAmount(String(amt)); setDepositError(''); }}
                    >
                      +₹{amt}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  className="action-btn"
                  style={{ width: '100%', marginTop: '1.2rem', padding: '0.85rem' }}
                  disabled={processing}
                >
                  {processing ? 'Generating Payment QR...' : `Proceed to Pay ₹${addAmount || 0}`}
                </button>
                <p style={{ textAlign: 'center', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.7rem' }}>
                  Min deposit ₹10 · Instant UPI QR Generation
                </p>
              </form>
            )}

            {/* STEP 2: SCAN QR & ENTER UTR */}
            {depositStep === 2 && (
              <form onSubmit={handleSubmitDepositUtr} className="wallet-modal-form">
                <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(139,92,246,0.25)', borderRadius: '16px', padding: '1rem', textAlign: 'center', marginBottom: '1rem' }}>
                  <div style={{ display: 'inline-block', padding: '10px', background: '#fff', borderRadius: '12px', marginBottom: '0.6rem' }}>
                    <img
                      src={paymentQR}
                      alt="Deposit QR"
                      width="160"
                      height="160"
                      style={{ display: 'block', borderRadius: '4px', imageRendering: 'crisp-edges' }}
                    />
                  </div>
                  <p style={{ fontSize: '0.78rem', color: '#94a3b8', margin: '0 0 0.5rem' }}>
                    Scan with any UPI app to pay <strong style={{ color: '#a78bfa' }}>₹{addAmount}</strong>
                  </p>

                  {/* UPI Copy Box */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.25)', borderRadius: '8px', padding: '0.5rem 0.8rem', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>UPI ID:</span>
                    <code style={{ color: '#c4b5fd', fontFamily: 'monospace', fontWeight: 'bold', fontSize: '0.85rem' }}>
                      {depositTxn?.upiId || 'Q264921089@ybl'}
                    </code>
                    <button
                      type="button"
                      onClick={copyDepositUpiId}
                      style={{
                        padding: '0.25rem 0.6rem',
                        background: copiedUpi ? 'rgba(34,197,94,0.2)' : 'rgba(139,92,246,0.2)',
                        border: `1px solid ${copiedUpi ? '#4ade80' : '#a78bfa'}`,
                        borderRadius: '4px',
                        color: copiedUpi ? '#4ade80' : '#c4b5fd',
                        fontSize: '0.7rem',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                      }}
                    >
                      {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                {/* Instructions */}
                <div style={{ background: 'rgba(234,179,8,0.06)', border: '1px solid rgba(234,179,8,0.15)', borderRadius: '8px', padding: '0.65rem 0.85rem', marginBottom: '1rem', fontSize: '0.74rem', color: '#fef08a' }}>
                  <strong>⚡ How to complete:</strong>
                  <ol style={{ margin: '0.3rem 0 0', paddingLeft: '1.1rem', lineHeight: '1.6' }}>
                    <li>Pay <strong>₹{addAmount}</strong> via GPay / PhonePe / Paytm / BHIM</li>
                    <li>Copy the 12-digit <strong>UTR / UPI Ref Number</strong> from app</li>
                    <li>Paste below and click submit for admin verification</li>
                  </ol>
                </div>

                <div className="form-group">
                  <label>12-Digit UTR / Transaction ID *</label>
                  <input
                    type="text"
                    placeholder="e.g. 426312598765"
                    value={depositUtr}
                    onChange={(e) => { setDepositUtr(e.target.value); setDepositError(''); }}
                    style={{ fontFamily: 'monospace', fontSize: '0.95rem' }}
                    required
                    autoFocus
                  />
                  {depositError && (
                    <p style={{ color: '#f87171', fontSize: '0.76rem', marginTop: '0.4rem' }}>{depositError}</p>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="tab-btn"
                    onClick={() => { setDepositStep(1); setDepositError(''); }}
                    style={{ flex: '1', padding: '0.75rem' }}
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="action-btn"
                    style={{ flex: '2', padding: '0.75rem' }}
                    disabled={processing || !depositUtr.trim()}
                  >
                    {processing ? 'Submitting...' : 'Submit Payment Proof'}
                  </button>
                </div>
              </form>
            )}

            {/* STEP 3: SUBMITTED SUCCESS */}
            {depositStep === 3 && (
              <div style={{ textAlign: 'center', padding: '1rem 0.5rem' }}>
                <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(34,197,94,0.15)', border: '2px solid #22c55e', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem', color: '#22c55e' }}>
                  <CheckCircle size={32} />
                </div>
                <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>Deposit Submitted!</h3>
                <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginBottom: '1.2rem', lineHeight: '1.5' }}>
                  Your deposit request of <strong style={{ color: '#4ade80' }}>₹{addAmount}</strong> with UTR <code style={{ color: '#fbbf24' }}>{depositUtr}</code> is now pending admin verification.
                </p>
                <div style={{ background: 'rgba(234,179,8,0.1)', border: '1px solid rgba(234,179,8,0.25)', borderRadius: '10px', padding: '0.8rem', marginBottom: '1.5rem', fontSize: '0.78rem', color: '#fde68a' }}>
                  ⏱ <strong>Verification Time:</strong> 5–15 minutes. Your wallet balance will be updated automatically as soon as the admin verifies your transaction.
                </div>
                <button
                  type="button"
                  className="action-btn"
                  style={{ width: '100%', padding: '0.8rem' }}
                  onClick={handleCloseAddModal}
                >
                  View in Transactions
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: WITHDRAW ── */}
      {showWithdrawModal && (
        <div className="modal-overlay fade-in" onClick={() => setShowWithdrawModal(false)}>
          <div className="modal-content wallet-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <SendHorizontal size={20} style={{ color: 'var(--purple-light)' }} />
                <h3>Withdraw Earnings</h3>
              </div>
              <button className="modal-close-btn" onClick={() => setShowWithdrawModal(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleWithdraw} className="wallet-modal-form">
              <div className="wallet-modal-balance-hint">
                <span>Available:</span>
                <strong>₹{profileData.walletBalance}</strong>
              </div>

              <div className="form-group">
                <label>Withdrawal Amount (₹)</label>
                <div className="wallet-input-wrap">
                  <span className="wallet-input-prefix">₹</span>
                  <input
                    type="number"
                    min="50"
                    max={profileData.walletBalance}
                    placeholder="Min ₹50"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>UPI ID</label>
                <input
                  type="text"
                  placeholder="e.g. yourname@okaxis"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Note / Team Name (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Scrim prize withdrawal"
                  value={withdrawNotes}
                  onChange={(e) => setWithdrawNotes(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="action-btn"
                style={{ width: '100%', marginTop: '1rem', background: 'linear-gradient(135deg, #10b981, #059669)' }}
                disabled={processing}
              >
                {processing ? 'Submitting Request...' : `Withdraw ₹${withdrawAmount || 0}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: CREATE / EDIT TEAM (Team Name, Logo, Number, All Map Drops) ── */}
      {showTeamModal && (
        <div className="modal-overlay fade-in" onClick={() => setShowTeamModal(false)}>
          <div className="modal-content wallet-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '470px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Users size={20} style={{ color: 'var(--purple-light)' }} />
                <h3>{editingTeam ? 'Edit Team' : 'Create New Team'}</h3>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setShowTeamModal(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveTeam} className="wallet-modal-form" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {teamModalError && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  borderRadius: '8px',
                  padding: '0.6rem 0.75rem',
                  color: '#fca5a5',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}>
                  <AlertCircle size={15} />
                  <span>{teamModalError}</span>
                </div>
              )}

              {/* 1. Team Name */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="multi-team-name">Team Name *</label>
                <input
                  id="multi-team-name"
                  type="text"
                  placeholder="Enter team name"
                  value={teamForm.teamName}
                  onChange={(e) => setTeamForm((prev) => ({ ...prev, teamName: e.target.value }))}
                  required
                />
              </div>

              {/* 2. Team Logo */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="multi-team-logo">Team Logo</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{
                    width: '54px',
                    height: '54px',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    background: 'rgba(139, 92, 246, 0.12)',
                    border: '1px solid rgba(139, 92, 246, 0.35)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    {teamForm.teamLogo ? (
                      <img src={teamForm.teamLogo} alt="Team Logo Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <Shield size={22} style={{ color: '#c084fc', opacity: 0.7 }} />
                    )}
                  </div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <label
                      htmlFor="multi-team-logo"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '0.45rem 0.85rem',
                        background: 'rgba(124, 58, 237, 0.2)',
                        border: '1px solid rgba(168, 85, 247, 0.45)',
                        borderRadius: '8px',
                        color: '#e9d5ff',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        margin: 0,
                      }}
                    >
                      <Camera size={14} />
                      <span>{teamForm.teamLogo ? 'Change Logo Image' : 'Upload Logo Image'}</span>
                    </label>
                    <input
                      id="multi-team-logo"
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={handleTeamLogoFileChange}
                    />
                    {teamForm.teamLogo && (
                      <button
                        type="button"
                        onClick={() => setTeamForm((prev) => ({ ...prev, teamLogo: '' }))}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#f87171',
                          fontSize: '0.72rem',
                          textAlign: 'left',
                          padding: 0,
                          cursor: 'pointer',
                        }}
                      >
                        Remove logo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 3. Number */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="multi-team-number">Number *</label>
                <input
                  id="multi-team-number"
                  type="tel"
                  placeholder="Enter 10-digit contact number"
                  value={teamForm.number}
                  onChange={(e) => setTeamForm((prev) => ({ ...prev, number: e.target.value }))}
                  required
                />
              </div>

              {/* 4. Drops (All Official Maps from Drop Details) */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ marginBottom: '0.45rem', display: 'block' }}>
                  Drops (Map-Wise Drop Locations)
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {OFFICIAL_DROP_MAPS.map((m) => {
                    const dlId = `multi-team-drop-${m.key}`;
                    const listId = `multi-team-drop-list-${m.key}`;
                    const suggestions = getMapDropOptions(m.label);
                    return (
                      <div
                        key={m.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          background: 'rgba(15, 10, 32, 0.7)',
                          border: '1px solid rgba(139, 92, 246, 0.25)',
                          borderRadius: '10px',
                          padding: '0.35rem 0.55rem',
                        }}
                      >
                        <span
                          style={{
                            minWidth: '68px',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            color: m.color,
                            letterSpacing: '0.4px',
                          }}
                        >
                          {m.label}
                        </span>
                        <input
                          id={dlId}
                          type="text"
                          list={listId}
                          placeholder={`Select or enter ${m.label} drop...`}
                          value={teamForm.dropLocations?.[m.key] || ''}
                          onChange={(e) =>
                            setTeamForm((prev) => ({
                              ...prev,
                              dropLocations: {
                                ...(prev.dropLocations || {}),
                                [m.key]: e.target.value,
                              },
                            }))
                          }
                          style={{
                            flex: 1,
                            background: 'transparent',
                            border: 'none',
                            padding: '0.35rem 0.25rem',
                            color: '#ffffff',
                            fontSize: '0.84rem',
                            outline: 'none',
                          }}
                        />
                        <datalist id={listId}>
                          {suggestions.map((loc) => (
                            <option key={loc} value={loc} />
                          ))}
                        </datalist>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.35rem' }}>
                <button
                  type="button"
                  className="tab-btn"
                  style={{ flex: 1 }}
                  onClick={() => setShowTeamModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="action-btn"
                  style={{ flex: 2 }}
                  disabled={teamSaving}
                >
                  <Save size={16} />
                  <span>{teamSaving ? 'Saving...' : (editingTeam ? 'Update Team' : 'Create Team')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: WITHDRAWAL SUCCESS POPUP ── */}
      <WithdrawalSuccessModal
        isOpen={showWithdrawalSuccessModal}
        onClose={() => setShowWithdrawalSuccessModal(false)}
        data={withdrawalSuccessData}
      />
    </div>
  );
}

export default Profile;
