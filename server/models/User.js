import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true, trim: true },
  password: { type: String, required: true, minlength: 6 },
  name: { type: String, default: '', trim: true },
  teamName: { type: String, trim: true },
  registrationNumber: { type: Number, unique: true, sparse: true },
  walletBalance: { type: Number, default: 0, min: 0 },
  teamLogo: { type: String, default: '' },
  whatsappNumber: { type: String, default: '', trim: true },
  erangelDrop: { type: String, default: '', trim: true },
  rondoDrop: { type: String, default: '', trim: true },
  miramarDrop: { type: String, default: '', trim: true },
  sanhokDrop: { type: String, default: '', trim: true },
  vikendiDrop: { type: String, default: '', trim: true },
}, { timestamps: true });

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.model('User', userSchema);
