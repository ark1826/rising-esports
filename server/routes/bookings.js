import express from 'express';
import crypto from 'crypto';
import { Booking } from '../models/Booking.js';
import { User } from '../models/User.js';
import { Team } from '../models/Team.js';
import { Slot } from '../models/Slot.js';
import { Tournament } from '../models/Tournament.js';
import { Notification } from '../models/Notification.js';
import { protect, userProtect } from '../middleware/auth.js';
import { normalizeDropLocations, applyTeamDropsToSlotDoc } from '../utils/dropUtils.js';

const router = express.Router();

const generateOrderId = (prefix = 'ORD') =>
  `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

// Helper: Resolve selected Team (or fallback starter Team / User) for booking snapshots
const resolveUserTeamSnapshot = async (userId, requestedTeamId) => {
  const userDoc = await User.findById(userId).select('teamName teamLogo phone whatsappNumber registrationNumber erangelDrop rondoDrop miramarDrop sanhokDrop vikendiDrop').lean();
  let teamDoc = null;
  if (requestedTeamId) {
    teamDoc = await Team.findOne({ _id: requestedTeamId, userId }).lean();
  }
  if (!teamDoc) {
    teamDoc = await Team.findOne({ userId }).sort({ createdAt: 1 }).lean();
  }
  return {
    teamId: teamDoc?._id || null,
    teamName: teamDoc?.teamName || userDoc?.teamName || (userDoc?.phone ? `Team ${userDoc.phone.slice(-4)}` : 'Unknown Team'),
    teamLogo: teamDoc?.teamLogo || userDoc?.teamLogo || '',
    teamNumber: teamDoc?.number || userDoc?.whatsappNumber || userDoc?.phone || '',
    dropLocations: normalizeDropLocations(teamDoc?.dropLocations, userDoc),
    userDoc,
  };
};

// GET /api/bookings — Admin: get all bookings
router.get('/', protect, async (req, res) => {
  try {
    const bookings = await Booking.find()
      .populate('userId', 'phone teamName registrationNumber')
      .populate('slotId', 'matchName slotTime price entryFee date timing')
      .populate('tournamentId', 'title game date location prizePool entryFee')
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/bookings/create — User: create a UPI booking (pending_verification)
router.post('/create', userProtect, async (req, res) => {
  const { slotId, tournamentId, utrNumber, teamId } = req.body;
  const userId = req.user._id;

  if (!slotId && !tournamentId) {
    return res.status(400).json({ message: 'slotId or tournamentId is required' });
  }
  if (!utrNumber || !utrNumber.trim()) {
    return res.status(400).json({ message: 'UPI Transaction ID (UTR) is required' });
  }

  try {
    let amountInRupees = 0;
    let type = 'slot';
    let targetName = 'Event';
    let query = { userId };

    if (slotId) {
      const slot = await Slot.findById(slotId);
      if (!slot) return res.status(404).json({ message: 'Slot not found' });

      const bookingCount = await Booking.countDocuments({
        slotId,
        paymentStatus: { $in: ['pending_verification', 'paid'] },
      });
      if (bookingCount >= (slot.maxTeams || 20)) {
        return res.status(400).json({ message: 'This slot is full' });
      }

      amountInRupees = Number(slot.price || slot.entryFee || 0);
      type = 'slot';
      targetName = slot.matchName || 'Match Slot';
      query.slotId = slotId;
    } else {
      const tournament = await Tournament.findById(tournamentId);
      if (!tournament) return res.status(404).json({ message: 'Tournament not found' });

      amountInRupees = Number(tournament.entryFee || 0);
      type = 'tournament';
      targetName = tournament.title || 'Tournament';
      query.tournamentId = tournamentId;
    }

    // Check for existing active booking
    const existingBooking = await Booking.findOne(query);
    if (existingBooking) {
      if (existingBooking.paymentStatus === 'paid') {
        return res.status(400).json({ message: 'You have already registered and paid for this.' });
      }
      if (existingBooking.paymentStatus === 'pending_verification') {
        return res.status(400).json({ message: 'Your payment is already submitted and awaiting verification.' });
      }
      // If failed, delete and allow retry
      if (existingBooking.paymentStatus === 'failed') {
        await Booking.findByIdAndDelete(existingBooking._id);
      }
    }

    const orderId = generateOrderId('UPI');

    const { teamId: resolvedTeamId, teamName, teamLogo, teamNumber, dropLocations } = await resolveUserTeamSnapshot(userId, teamId);
    const booking = await Booking.create({
      userId,
      teamId: resolvedTeamId,
      teamName,
      teamLogo,
      teamNumber,
      slotId: slotId || undefined,
      tournamentId: tournamentId || undefined,
      type,
      amount: amountInRupees,
      paymentStatus: 'pending_verification',
      paymentMethod: 'upi',
      utrNumber: utrNumber.trim(),
      merchantTransactionId: orderId,
      dropLocations,
    });

    console.log(`[UPI Booking] Created booking ${booking._id} for ${targetName} — UTR: ${utrNumber.trim()}`);

    res.status(201).json({
      success: true,
      bookingId: booking._id,
      orderId,
      amount: amountInRupees,
      type,
      targetName,
      paymentStatus: 'pending_verification',
      message: 'Payment submitted! Your booking is pending admin verification.',
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'You already have an active booking for this slot.' });
    }
    console.error('UPI Booking creation error:', error);
    res.status(500).json({ message: error.message || 'Failed to create booking' });
  }
});

// PUT /api/bookings/:id/verify — Admin: approve or reject a UPI payment
router.put('/:id/verify', protect, async (req, res) => {
  const { status, note } = req.body; // status: 'paid' | 'failed'

  if (!['paid', 'failed'].includes(status)) {
    return res.status(400).json({ message: 'Status must be "paid" or "failed"' });
  }

  try {
    const booking = await Booking.findById(req.params.id)
      .populate('userId', 'phone teamName')
      .populate('slotId', 'matchName entryFee')
      .populate('tournamentId', 'title entryFee');

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.paymentStatus === 'paid') {
      return res.status(400).json({ message: 'Booking is already verified as paid' });
    }

    const adminInfo = req.admin;
    booking.paymentStatus = status;
    booking.verificationNote = note || '';
    booking.verifiedAt = new Date();
    booking.verifiedBy = adminInfo?.username || 'admin';

    if (status === 'paid') {
      booking.paidAt = new Date();
      booking.paymentId = booking.utrNumber || booking.merchantTransactionId;
    }

    await booking.save();

    // Automatically record team drop locations into Slot.dropDetails when UPI booking is verified
    if (status === 'paid' && booking.slotId) {
      try {
        const slotDoc = await Slot.findById(booking.slotId._id || booking.slotId);
        if (slotDoc) {
          const snapshot = await resolveUserTeamSnapshot(booking.userId?._id || booking.userId, booking.teamId);
          const mergedDrops = normalizeDropLocations(
            { ...snapshot.dropLocations, ...(booking.dropLocations || {}) },
            snapshot.userDoc
          );
          if (applyTeamDropsToSlotDoc(slotDoc, {
            userId: booking.userId?._id || booking.userId,
            teamId: booking.teamId || snapshot.teamId,
            teamName: booking.teamName || snapshot.teamName,
            teamLogo: booking.teamLogo || snapshot.teamLogo,
            registrationNumber: snapshot.userDoc?.registrationNumber || '',
            dropLocations: mergedDrops,
          })) {
            await slotDoc.save();
          }
        }
      } catch (dropSyncErr) {
        console.warn('[UPI Verify] Could not sync dropDetails to slot:', dropSyncErr.message);
      }
    }

    // Create user notification
    try {
      const eventName = booking.slotId?.matchName || booking.tournamentId?.title || 'match registration';
      if (status === 'paid') {
        await Notification.create({
          userId: booking.userId?._id || booking.userId,
          title: 'Match Slot Confirmed! 🎮',
          message: `Your payment of ₹${booking.amount} for ${eventName} is verified! Your slot is confirmed.`,
          type: 'booking_approved',
          amount: booking.amount,
          status: 'approved',
          metadata: { bookingId: booking._id, utrNumber: booking.utrNumber },
        });
      } else {
        await Notification.create({
          userId: booking.userId?._id || booking.userId,
          title: 'Registration Payment Failed ❌',
          message: `Payment verification for ${eventName} was rejected${note ? ': ' + note : '.'}`,
          type: 'booking_rejected',
          amount: booking.amount,
          status: 'rejected',
          metadata: { bookingId: booking._id, reason: note },
        });
      }
    } catch (notifErr) {
      console.error('Failed to create booking notification:', notifErr);
    }

    console.log(`[UPI Verify] Booking ${booking._id} marked as ${status} by admin`);

    res.json({
      success: true,
      message: `Booking ${status === 'paid' ? 'approved' : 'rejected'} successfully`,
      booking,
    });
  } catch (error) {
    console.error('Booking verification error:', error);
    res.status(500).json({ message: error.message || 'Failed to verify booking' });
  }
});

// GET /api/bookings/pending-verification — Admin: get all UPI bookings awaiting verification
router.get('/pending-verification', protect, async (req, res) => {
  try {
    const bookings = await Booking.find({ paymentStatus: 'pending_verification' })
      .populate('userId', 'phone teamName registrationNumber')
      .populate('slotId', 'matchName date timing entryFee price')
      .populate('tournamentId', 'title game date entryFee')
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/bookings/status/:orderId — Read booking status from DB
router.get('/status/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params;
    if (!orderId) return res.status(400).json({ message: 'orderId is required' });

    const booking = await Booking.findOne({
      $or: [
        { merchantTransactionId: orderId },
        { _id: orderId.length === 24 ? orderId : undefined },
      ],
    })
      .populate('userId', 'name username phone teamName registrationNumber email')
      .populate('slotId', 'matchName slotTime price entryFee maxTeams mode date timing teams')
      .populate('tournamentId', 'title game date entryFee prizePool');

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found for this order ID' });
    }

    const statusMap = {
      paid: { success: true, paymentStatus: 'paid', message: 'Payment completed successfully!' },
      pending_verification: { success: true, paymentStatus: 'pending_verification', message: 'Payment submitted — awaiting admin verification.' },
      pending: { success: false, paymentStatus: 'pending', message: 'Payment is pending.' },
      failed: { success: false, paymentStatus: 'failed', message: 'Payment failed or was rejected.' },
    };

    const result = statusMap[booking.paymentStatus] || statusMap.failed;
    return res.json({ ...result, booking });
  } catch (error) {
    console.error('Booking status error:', error.message);
    res.status(500).json({ message: error.message || 'Failed to check booking status' });
  }
});

// GET /api/bookings/my & /api/bookings/my-bookings — Current user's bookings
const getMyBookings = async (req, res) => {
  try {
    const [bookings, userTeams] = await Promise.all([
      Booking.find({ userId: req.user._id })
        .populate('userId', 'teamName teamLogo phone whatsappNumber registrationNumber')
        .populate('slotId', 'matchName slotTime entryFee price maxTeams date timing maps mode note lobby category scheduleMatches prizeDistribution info description rules registrationStatus customLink whatsappLink roomId roomPassword')
        .populate('tournamentId', 'title game date location entryFee prizePool status')
        .sort({ createdAt: -1 })
        .lean(),
      Team.find({ userId: req.user._id }).sort({ createdAt: 1 }).lean(),
    ]);

    const fallbackTeam = userTeams[0] || null;
    const sanitized = bookings.map((b) => {
      const isPaid = b.paymentStatus === 'paid';
      let safeSlot = b.slotId;
      let waLink = '';
      if (safeSlot && typeof safeSlot === 'object') {
        const rawLink = (safeSlot.whatsappLink || safeSlot.customLink || '').trim();
        waLink = isPaid ? rawLink : '';
        if (!isPaid) {
          const { roomId, roomPassword, whatsappLink, customLink, ...rest } = safeSlot;
          safeSlot = rest;
        }
      }
      const userObj = b.userId && typeof b.userId === 'object' ? b.userId : null;
      return {
        ...b,
        slotId: safeSlot,
        teamName: b.teamName || fallbackTeam?.teamName || userObj?.teamName || 'Your Team',
        teamLogo: b.teamLogo || fallbackTeam?.teamLogo || userObj?.teamLogo || '',
        teamNumber: b.teamNumber || fallbackTeam?.number || userObj?.whatsappNumber || userObj?.phone || '',
        whatsappLink: waLink,
      };
    });

    res.json(sanitized);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

router.get('/my', userProtect, getMyBookings);
router.get('/my-bookings', userProtect, getMyBookings);

export default router;
