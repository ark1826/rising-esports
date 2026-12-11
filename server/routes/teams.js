import express from 'express';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { Ranking } from '../models/Ranking.js';
import { Booking } from '../models/Booking.js';
import { Slot } from '../models/Slot.js';
import { protect, userProtect } from '../middleware/auth.js';
import {
  normalizeDropLocations,
  formatDropsSummary,
  applyTeamDropsToSlotDoc,
} from '../utils/dropUtils.js';

const router = express.Router();

const normalizeContactNumber = (rawInput) => {
  const raw = String(rawInput || '').trim();
  if (!raw) {
    return { error: 'Team contact number is required' };
  }
  if (/whatsapp\.com|wa\.me|http:\/\/|https:\/\//i.test(raw)) {
    return { error: 'Please enter a valid contact phone number, not a link.' };
  }
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return { error: 'Please enter a valid 10-digit contact number (e.g. 9876543210).' };
  }
  let normalized = raw;
  if (digits.length === 10) {
    normalized = `+91 ${digits}`;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    normalized = `+91 ${digits.slice(1)}`;
  } else if (digits.length === 12 && digits.startsWith('91')) {
    normalized = `+91 ${digits.slice(2)}`;
  } else {
    normalized = raw.startsWith('+') ? raw : `+${digits}`;
  }
  return { value: normalized };
};

// Public: Get all registered teams (safe public summary)
router.get('/', async (req, res) => {
  try {
    const teams = await Team.find()
      .select('_id userId teamName teamLogo drops dropLocations teamTag createdAt')
      .sort({ createdAt: -1 })
      .lean();
    res.json(teams);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// User Protected: Get logged-in user's teams (auto-migrates legacy single User team once if needed)
router.get('/my', userProtect, async (req, res) => {
  try {
    let teams = await Team.find({ userId: req.user._id }).sort({ createdAt: 1 });

    // Backward-compatibility: if existing account has a teamName on User doc and 0 Team records, seed it once
    if (teams.length === 0 && req.user.teamName && req.user.teamName.trim()) {
      const normalizedDrops = normalizeDropLocations({}, req.user);
      const migrated = await Team.create({
        userId: req.user._id,
        teamName: req.user.teamName.trim(),
        teamLogo: req.user.teamLogo || '',
        number: (req.user.whatsappNumber || req.user.phone || '').trim() || req.user.phone,
        dropLocations: normalizedDrops,
        drops: formatDropsSummary(normalizedDrops),
      });
      teams = [migrated];
    }

    res.json(teams);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// User Protected: Create a new team under the logged-in user account
router.post('/', userProtect, async (req, res) => {
  try {
    const { teamName, teamLogo, number, drops, dropLocations } = req.body;

    if (!teamName || !String(teamName).trim()) {
      return res.status(400).json({ message: 'Team Name is required' });
    }

    const numCheck = normalizeContactNumber(number);
    if (numCheck.error) {
      return res.status(400).json({ message: numCheck.error });
    }

    const normalizedDrops = normalizeDropLocations(dropLocations);
    const summaryDrops = formatDropsSummary(normalizedDrops, drops);

    const team = await Team.create({
      userId: req.user._id,
      teamName: String(teamName).trim(),
      teamLogo: teamLogo ? String(teamLogo).trim() : '',
      number: numCheck.value,
      dropLocations: normalizedDrops,
      drops: summaryDrops,
    });

    // Populate user's default teamName if they didn't have one yet
    if (!req.user.teamName || !req.user.teamName.trim()) {
      await User.findByIdAndUpdate(req.user._id, {
        $set: {
          teamName: team.teamName,
          ...(team.teamLogo ? { teamLogo: team.teamLogo } : {}),
        },
      });
    }

    res.status(201).json({
      message: 'Team created successfully!',
      team,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// User Protected: Edit an existing team independently
router.put('/:id', userProtect, async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) {
      return res.status(404).json({ message: 'Team not found' });
    }

    if (team.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You are only authorized to edit your own teams' });
    }

    const { teamName, teamLogo, number, drops, dropLocations } = req.body;

    if (teamName !== undefined) {
      if (!String(teamName).trim()) {
        return res.status(400).json({ message: 'Team Name cannot be empty' });
      }
      team.teamName = String(teamName).trim();
    }

    if (teamLogo !== undefined) {
      team.teamLogo = String(teamLogo || '').trim();
    }

    if (number !== undefined) {
      const numCheck = normalizeContactNumber(number);
      if (numCheck.error) {
        return res.status(400).json({ message: numCheck.error });
      }
      team.number = numCheck.value;
    }

    if (dropLocations && typeof dropLocations === 'object') {
      team.dropLocations = normalizeDropLocations(dropLocations);
    }

    if (dropLocations && typeof dropLocations === 'object') {
      team.drops = formatDropsSummary(team.dropLocations, drops !== undefined ? drops : team.drops);
    } else if (drops !== undefined) {
      team.drops = drops !== null ? String(drops).trim() : '';
    }

    await team.save();

    // Keep linked Ranking doc synced if present
    try {
      await Ranking.updateMany(
        { teamId: team._id },
        {
          $set: {
            teamName: team.teamName,
            logo: team.teamLogo,
            drops: team.drops,
          },
        }
      );
    } catch (syncErr) {
      console.warn('Could not sync ranking on team update:', syncErr.message);
    }

    // Record / sync updated team dropLocations into active slot bookings and Slot.dropDetails
    try {
      const resolvedDrops = normalizeDropLocations(team.dropLocations);
      const matchingBookings = await Booking.find({
        slotId: { $exists: true },
        paymentStatus: { $in: ['paid', 'pending', 'pending_verification'] },
        $or: [
          { teamId: team._id },
          { userId: req.user._id, teamId: null },
        ],
      });

      const slotIdsToSync = new Map();
      for (const booking of matchingBookings) {
        booking.teamId = team._id;
        booking.teamName = team.teamName;
        booking.teamLogo = team.teamLogo;
        booking.teamNumber = team.number;
        booking.dropLocations = {
          ...(booking.dropLocations || {}),
          ...resolvedDrops,
        };
        booking.markModified('dropLocations');
        await booking.save();

        if (booking.paymentStatus === 'paid' && booking.slotId) {
          slotIdsToSync.set(String(booking.slotId), booking);
        }
      }

      if (slotIdsToSync.size > 0) {
        const ownerDoc = await User.findById(req.user._id).select('registrationNumber').lean();
        for (const [sId] of slotIdsToSync.entries()) {
          const slotDoc = await Slot.findById(sId);
          if (slotDoc && applyTeamDropsToSlotDoc(slotDoc, {
            userId: req.user._id,
            teamId: team._id,
            teamName: team.teamName,
            teamLogo: team.teamLogo,
            registrationNumber: ownerDoc?.registrationNumber || '',
            dropLocations: resolvedDrops,
          })) {
            await slotDoc.save();
          }
        }
      }
    } catch (dropSyncErr) {
      console.warn('Could not sync drop details on team update:', dropSyncErr.message);
    }

    res.json({
      message: 'Team details updated successfully!',
      team,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// User Protected: Delete one of their teams
router.delete('/:id', userProtect, async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) {
      return res.status(404).json({ message: 'Team not found' });
    }

    if (team.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You are only authorized to delete your own teams' });
    }

    await Team.findByIdAndDelete(req.params.id);

    // Clean up 0-stat ranking entries specifically tied to this teamId
    try {
      await Ranking.deleteMany({ teamId: team._id, totalPoints: 0, totalMatches: 0 });
    } catch {
      // ignore
    }

    res.json({ message: 'Team removed successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Admin Protected: View all teams across users
router.get('/admin/all', protect, async (req, res) => {
  try {
    const teams = await Team.find()
      .populate('userId', 'phone registrationNumber teamName')
      .sort({ createdAt: -1 })
      .lean();
    res.json(teams);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
