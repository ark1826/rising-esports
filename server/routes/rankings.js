import express from 'express';
import { Ranking } from '../models/Ranking.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { recomputeRanks } from '../utils/rankingUtils.js';
import { formatDropsSummary } from '../utils/dropUtils.js';

const router = express.Router();

// Public: Get all rankings (merges explicit Ranking entries with all registered Teams and legacy User teams)
router.get('/', async (req, res) => {
  try {
    const [rankingDocs, teams, legacyUsers] = await Promise.all([
      Ranking.find().lean(),
      Team.find().lean(),
      User.find({ teamName: { $exists: true, $ne: '' } })
        .select('_id teamName teamLogo registrationNumber erangelDrop miramarDrop rondoDrop sanhokDrop vikendiDrop createdAt')
        .lean(),
    ]);

    const teamById = new Map();
    const unmergedTeamsByName = new Map();
    const usersWithTeams = new Set();

    teams.forEach((t) => {
      teamById.set(String(t._id), t);
      usersWithTeams.add(String(t.userId));
      const key = (t.teamName || '').trim().toLowerCase();
      if (key) {
        if (!unmergedTeamsByName.has(key)) unmergedTeamsByName.set(key, []);
        unmergedTeamsByName.get(key).push(t);
      }
    });

    const usedTeamIds = new Set();
    const seenLegacyNames = new Set();
    const mergedList = [];

    // 1. Include all explicit Ranking docs and enrich with matching Team metadata (logo, drops)
    rankingDocs.forEach((r) => {
      let matchedTeam = null;
      if (r.teamId && teamById.has(String(r.teamId)) && !usedTeamIds.has(String(r.teamId))) {
        matchedTeam = teamById.get(String(r.teamId));
      } else {
        const key = (r.teamName || '').trim().toLowerCase();
        const candidates = unmergedTeamsByName.get(key) || [];
        const available = candidates.find((c) => !usedTeamIds.has(String(c._id)));
        if (available) matchedTeam = available;
      }

      if (matchedTeam) {
        usedTeamIds.add(String(matchedTeam._id));
      }

      const normName = (matchedTeam?.teamName || r.teamName || '').trim().toLowerCase();
      if (normName) seenLegacyNames.add(normName);

      const rawTeamDrops = matchedTeam?.drops != null ? String(matchedTeam.drops).trim() : '';
      const rawRankDrops = r.drops != null ? String(r.drops).trim() : '';
      const cleanDrops = formatDropsSummary(matchedTeam?.dropLocations, (rawTeamDrops && rawTeamDrops !== '0') ? rawTeamDrops : (rawRankDrops && rawRankDrops !== '0' ? rawRankDrops : ''));

      mergedList.push({
        ...r,
        teamId: matchedTeam?._id || r.teamId || null,
        userId: matchedTeam?.userId || r.userId || null,
        teamName: matchedTeam?.teamName || r.teamName,
        logo: matchedTeam?.teamLogo || r.logo || '',
        drops: cleanDrops,
        isRegisteredTeam: Boolean(matchedTeam),
        hasExplicitRanking: true,
      });
    });

    // 2. Include ALL remaining registered Teams independently (no restriction per user)
    teams.forEach((team) => {
      if (usedTeamIds.has(String(team._id))) return;
      const normName = (team.teamName || '').trim().toLowerCase();
      if (normName) seenLegacyNames.add(normName);

      const rawDrops = team.drops != null ? String(team.drops).trim() : '';
      mergedList.push({
        _id: `team_${team._id}`,
        teamId: team._id,
        userId: team.userId,
        teamName: team.teamName,
        teamTag: team.teamTag || '',
        logo: team.teamLogo || '',
        drops: formatDropsSummary(team.dropLocations, rawDrops && rawDrops !== '0' ? rawDrops : ''),
        totalMatches: 0,
        placePoints: 0,
        finishes: 0,
        wwcd: 0,
        totalPoints: 0,
        isRegisteredTeam: true,
        hasExplicitRanking: false,
        createdAt: team.createdAt,
      });
    });

    // 3. Include legacy Users who registered with a teamName but haven't created a Team record yet
    legacyUsers.forEach((u) => {
      if (usersWithTeams.has(String(u._id))) return;
      const normName = (u.teamName || '').trim().toLowerCase();
      if (!normName || seenLegacyNames.has(normName)) return;
      seenLegacyNames.add(normName);

      mergedList.push({
        _id: `user_${u._id}`,
        teamId: null,
        userId: u._id,
        teamName: u.teamName.trim(),
        teamTag: '',
        logo: u.teamLogo || '',
        drops: formatDropsSummary({
          erangel: u.erangelDrop,
          miramar: u.miramarDrop,
          rondo: u.rondoDrop,
          sanhok: u.sanhokDrop,
          vikendi: u.vikendiDrop,
        }),
        totalMatches: 0,
        placePoints: 0,
        finishes: 0,
        wwcd: 0,
        totalPoints: 0,
        isRegisteredTeam: true,
        hasExplicitRanking: false,
        createdAt: u.createdAt,
      });
    });

    // 4. Sort consistently: Total Points DESC -> Finishes DESC -> WWCD DESC -> Team Name ASC
    mergedList.sort((a, b) => {
      const ptsDiff = (Number(b.totalPoints) || 0) - (Number(a.totalPoints) || 0);
      if (ptsDiff !== 0) return ptsDiff;
      const finDiff = (Number(b.finishes) || 0) - (Number(a.finishes) || 0);
      if (finDiff !== 0) return finDiff;
      const wwcdDiff = (Number(b.wwcd) || 0) - (Number(a.wwcd) || 0);
      if (wwcdDiff !== 0) return wwcdDiff;
      return (a.teamName || '').localeCompare(b.teamName || '');
    });

    const ranked = mergedList.map((entry, index) => ({
      ...entry,
      rank: index + 1,
    }));

    res.json(ranked);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Protected: Create ranking
router.post('/', protect, async (req, res) => {
  try {
    const count = await Ranking.countDocuments();
    if (count >= 200) {
      return res.status(400).json({ message: 'Maximum limit of 200 rankings reached.' });
    }
    const ranking = await Ranking.create(req.body);
    await recomputeRanks();
    res.status(201).json(ranking);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Protected: Update ranking (supports promoting a dynamically included team_ / user_ row to a persisted Ranking doc)
router.put('/:id', protect, async (req, res) => {
  try {
    const { id } = req.params;
    const payload = { ...req.body };
    delete payload._id;

    let ranking;
    if (id.startsWith('team_')) {
      const teamId = id.replace('team_', '');
      ranking = await Ranking.findOneAndUpdate(
        { teamId },
        { ...payload, teamId, rank: Number(payload.rank) || 1 },
        { upsert: true, new: true }
      );
    } else if (id.startsWith('user_')) {
      const userId = id.replace('user_', '');
      ranking = await Ranking.findOneAndUpdate(
        { userId, teamName: payload.teamName },
        { ...payload, userId, rank: Number(payload.rank) || 1 },
        { upsert: true, new: true }
      );
    } else {
      ranking = await Ranking.findByIdAndUpdate(id, payload, { new: true });
    }

    await recomputeRanks();
    res.json(ranking);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Protected: Delete ranking
router.delete('/:id', protect, async (req, res) => {
  try {
    const { id } = req.params;
    if (id.startsWith('team_') || id.startsWith('user_')) {
      return res.status(400).json({
        message: 'This entry comes directly from a registered user team profile. Registered teams automatically appear in rankings.',
      });
    }
    await Ranking.findByIdAndDelete(id);
    await recomputeRanks();
    res.json({ message: 'Ranking removed' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

export default router;
