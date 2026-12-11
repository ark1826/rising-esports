import express from 'express';
import { Requirement } from '../models/Requirement.js';
import { userProtect, protect as adminProtect } from '../middleware/auth.js';

const router = express.Router();

// Helper to validate YouTube or Instagram URLs
const isValidClipsUrl = (urlString) => {
  if (!urlString || typeof urlString !== 'string') return false;
  const trimmed = urlString.trim();
  try {
    const urlObj = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
    const host = urlObj.hostname.toLowerCase();
    const isYouTube = host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com' || host === 'youtu.be';
    const isInstagram = host === 'instagram.com' || host === 'www.instagram.com' || host === 'm.instagram.com';
    return isYouTube || isInstagram;
  } catch {
    return false;
  }
};

// ──────────────────────────────────────────────
// PUBLIC ROUTES
// ──────────────────────────────────────────────

// GET /api/requirements — Get all active published requirements
router.get('/', async (req, res) => {
  try {
    const { type } = req.query;
    const filter = { status: 'active', isPublished: { $ne: false } };
    if (type && (type === 'PLAYER' || type === 'TEAM')) {
      filter.type = type;
    }

    const requirements = await Requirement.find(filter)
      .populate('user', 'teamName registrationNumber phone whatsappNumber teamLogo')
      .sort({ updatedAt: -1, createdAt: -1 });

    res.json(requirements);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ──────────────────────────────────────────────
// USER PROTECTED ROUTES
// ──────────────────────────────────────────────

// GET /api/requirements/my — Get logged-in user's own requirements (published + drafts)
router.get('/my', userProtect, async (req, res) => {
  try {
    const requirements = await Requirement.find({
      user: req.user._id,
      status: { $ne: 'deleted' },
    })
      .populate('user', 'teamName registrationNumber phone whatsappNumber teamLogo')
      .sort({ updatedAt: -1, createdAt: -1 });

    res.json(requirements);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Helper to validate requirement fields consistently on create and edit
const validateRequirementBody = (body) => {
  const { type, device, role, availability, playingTime, age, experience, contact, clips } = body;

  if (!type || (type !== 'PLAYER' && type !== 'TEAM')) {
    return 'Requirement type must be either PLAYER or TEAM';
  }
  if (!device || !String(device).trim()) return 'Device is required';
  if (!role || !String(role).trim()) return 'Role is required';
  if (!age || !String(age).trim()) return 'Age is required';
  if (!experience || !String(experience).trim()) return 'Experience is required';
  if (!contact || !String(contact).trim()) return 'Contact information is required';

  if (type === 'PLAYER') {
    if (!availability || !String(availability).trim()) {
      return 'Availability is required for Looking for Player';
    }
  } else if (type === 'TEAM') {
    if (!playingTime || !String(playingTime).trim()) {
      return 'Playing Time is required for Looking for Team';
    }
    if (!clips || !String(clips).trim()) {
      return 'Clips link is required for Looking for Team';
    }
    if (!isValidClipsUrl(clips)) {
      return 'Invalid Clips URL. Please provide a valid YouTube (video/Shorts) or Instagram (Reel/Post) link.';
    }
  }
  return null;
};

// POST /api/requirements — Publish a new requirement (or save as draft)
router.post('/', userProtect, async (req, res) => {
  try {
    const userId = req.user._id;
    const publishNow = req.body.isPublished !== false;

    // 1. Mandatory Business Rule: Maximum 2 active published requirements per user
    if (publishNow) {
      const publishedCount = await Requirement.countDocuments({
        user: userId,
        status: 'active',
        isPublished: { $ne: false },
      });

      if (publishedCount >= 2) {
        return res.status(400).json({
          message: 'You can have a maximum of 2 published requirements at a time. Please unpublish or remove one before publishing another.',
        });
      }
    } else {
      const totalCount = await Requirement.countDocuments({
        user: userId,
        status: { $ne: 'deleted' },
      });
      if (totalCount >= 5) {
        return res.status(400).json({
          message: 'Maximum limit of 5 total requirements (including drafts) reached.',
        });
      }
    }

    const validationError = validateRequirementBody(req.body);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const {
      type,
      device,
      role,
      availability,
      playingTime,
      age,
      experience,
      contact,
      achievements,
      additionalInfo,
      clips,
    } = req.body;

    const requirement = await Requirement.create({
      user: userId,
      type,
      device: device.trim(),
      role: role.trim(),
      availability: type === 'PLAYER' && availability ? availability.trim() : '',
      playingTime: type === 'TEAM' && playingTime ? playingTime.trim() : '',
      age: age.trim(),
      experience: experience.trim(),
      contact: contact.trim(),
      achievements: achievements ? achievements.trim() : '',
      additionalInfo: additionalInfo ? additionalInfo.trim() : '',
      clips: type === 'TEAM' && clips ? clips.trim() : '',
      status: 'active',
      isPublished: publishNow,
      isEdited: false,
      editedAt: null,
    });

    const populated = await Requirement.findById(requirement._id)
      .populate('user', 'teamName registrationNumber phone whatsappNumber teamLogo');

    res.status(201).json({
      message: publishNow ? 'Requirement published successfully!' : 'Requirement saved as draft!',
      requirement: populated,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// PUT /api/requirements/:id — Edit an existing requirement (without duplicating)
router.put('/:id', userProtect, async (req, res) => {
  try {
    const existing = await Requirement.findById(req.params.id);
    if (!existing || existing.status === 'deleted') {
      return res.status(404).json({ message: 'Requirement not found' });
    }

    if (existing.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You are only authorized to edit your own requirements' });
    }

    const nextPublished = req.body.isPublished !== undefined
      ? Boolean(req.body.isPublished)
      : existing.isPublished !== false;

    // Enforce max 2 active published requirements when publishing a draft
    if (nextPublished && existing.isPublished === false) {
      const otherPublishedCount = await Requirement.countDocuments({
        _id: { $ne: existing._id },
        user: req.user._id,
        status: 'active',
        isPublished: { $ne: false },
      });
      if (otherPublishedCount >= 2) {
        return res.status(400).json({
          message: 'You can have a maximum of 2 published requirements at a time. Please unpublish or remove one before publishing another.',
        });
      }
    }

    const validationError = validateRequirementBody({
      ...existing.toObject(),
      ...req.body,
    });
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const nextType = req.body.type || existing.type;
    existing.type = nextType;
    existing.device = String(req.body.device ?? existing.device).trim();
    existing.role = String(req.body.role ?? existing.role).trim();
    existing.availability = nextType === 'PLAYER' ? String(req.body.availability ?? existing.availability).trim() : '';
    existing.playingTime = nextType === 'TEAM' ? String(req.body.playingTime ?? existing.playingTime).trim() : '';
    existing.age = String(req.body.age ?? existing.age).trim();
    existing.experience = String(req.body.experience ?? existing.experience).trim();
    existing.contact = String(req.body.contact ?? existing.contact).trim();
    existing.achievements = req.body.achievements !== undefined ? String(req.body.achievements).trim() : existing.achievements;
    existing.additionalInfo = req.body.additionalInfo !== undefined ? String(req.body.additionalInfo).trim() : existing.additionalInfo;
    existing.clips = nextType === 'TEAM' ? String(req.body.clips ?? existing.clips).trim() : '';
    existing.status = 'active';
    existing.isPublished = nextPublished;
    existing.isEdited = true;
    existing.editedAt = new Date();

    await existing.save();

    const populated = await Requirement.findById(existing._id)
      .populate('user', 'teamName registrationNumber phone whatsappNumber teamLogo');

    res.json({
      message: nextPublished
        ? 'Requirement updated and published successfully!'
        : 'Requirement updated and saved as draft!',
      requirement: populated,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// PATCH /api/requirements/:id/publish — Toggle publish / draft status of user's own requirement
router.patch('/:id/publish', userProtect, async (req, res) => {
  try {
    const existing = await Requirement.findById(req.params.id);
    if (!existing || existing.status === 'deleted') {
      return res.status(404).json({ message: 'Requirement not found' });
    }

    if (existing.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You are only authorized to update your own requirements' });
    }

    const nextPublished = typeof req.body.isPublished === 'boolean'
      ? req.body.isPublished
      : existing.isPublished === false;

    if (nextPublished) {
      const otherPublishedCount = await Requirement.countDocuments({
        _id: { $ne: existing._id },
        user: req.user._id,
        status: 'active',
        isPublished: { $ne: false },
      });
      if (otherPublishedCount >= 2) {
        return res.status(400).json({
          message: 'You can have a maximum of 2 published requirements at a time. Please unpublish or remove one first.',
        });
      }
      existing.status = 'active';
    }

    existing.isPublished = nextPublished;
    await existing.save();

    const populated = await Requirement.findById(existing._id)
      .populate('user', 'teamName registrationNumber phone whatsappNumber teamLogo');

    res.json({
      message: nextPublished
        ? 'Requirement is now published and visible to everyone!'
        : 'Requirement moved to drafts.',
      requirement: populated,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE /api/requirements/:id — User removes their own requirement
router.delete('/:id', userProtect, async (req, res) => {
  try {
    const requirement = await Requirement.findById(req.params.id);

    if (!requirement) {
      return res.status(404).json({ message: 'Requirement not found' });
    }

    // Enforce ownership
    if (requirement.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You are only authorized to delete your own requirements' });
    }

    // Mark as deleted or delete document
    await Requirement.findByIdAndDelete(req.params.id);

    res.json({ message: 'Requirement removed successfully. Your slot is now available.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ──────────────────────────────────────────────
// ADMIN ROUTES
// ──────────────────────────────────────────────

// GET /api/requirements/admin/all — Admin: Get all requirements
router.get('/admin/all', adminProtect, async (req, res) => {
  try {
    const requirements = await Requirement.find()
      .populate('user', 'teamName registrationNumber phone whatsappNumber teamLogo')
      .sort({ createdAt: -1 });

    res.json(requirements);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE /api/requirements/admin/:id — Admin: Delete any requirement
router.delete('/admin/:id', adminProtect, async (req, res) => {
  try {
    const requirement = await Requirement.findById(req.params.id);
    if (!requirement) {
      return res.status(404).json({ message: 'Requirement not found' });
    }

    await Requirement.findByIdAndDelete(req.params.id);

    res.json({ message: 'Requirement deleted permanently by admin.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// PATCH /api/requirements/admin/:id/status — Admin: Toggle or update status
router.patch('/admin/:id/status', adminProtect, async (req, res) => {
  try {
    const { status } = req.body;
    if (!status || !['active', 'inactive', 'deleted'].includes(status)) {
      return res.status(400).json({ message: 'Valid status is required (active, inactive, deleted)' });
    }

    const requirement = await Requirement.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    ).populate('user', 'teamName registrationNumber phone whatsappNumber teamLogo');

    if (!requirement) {
      return res.status(404).json({ message: 'Requirement not found' });
    }

    res.json({ message: `Requirement status updated to ${status}`, requirement });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;

