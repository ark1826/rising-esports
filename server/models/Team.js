import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  teamName: {
    type: String,
    required: [true, 'Team Name is required'],
    trim: true,
  },
  teamLogo: {
    type: String,
    default: '',
  },
  number: {
    type: String,
    required: [true, 'Team contact number is required'],
    trim: true,
  },
  drops: {
    type: String,
    default: '',
    trim: true,
  },
  dropLocations: {
    erangel: { type: String, default: '', trim: true },
    miramar: { type: String, default: '', trim: true },
    rondo: { type: String, default: '', trim: true },
    sanhok: { type: String, default: '', trim: true },
    vikendi: { type: String, default: '', trim: true },
  },
  teamTag: {
    type: String,
    default: '',
    trim: true,
  },
}, { timestamps: true });

export const Team = mongoose.model('Team', teamSchema);
