import { z } from 'zod';
import {
  BachelorMajors,
  DaysOfWeek,
  TeachingClasses,
  TeachingMediums,
} from './user.constant';

const educationValidation = z
  .object({
    background: z.enum([
      'bangla medium',
      'english medium',
      'english version',
      'Madrasa',
      'specialized learning',
    ]),
    curriculum: z
      .enum(['Edexcell curriculam', 'Cambridge curriculam', 'IB curriculam'])
      .optional(),
    institute: z.string().min(1),
    group: z.enum(['science', 'commerce', 'humanities']),
    result: z.string().min(1),
    passingYear: z.string().length(4),
  })
  .refine(
    (data) => {
      // Curriculum শুধুমাত্র 'english medium' এর জন্য allowed
      if (data.background !== 'english medium' && data.curriculum) {
        return false;
      }
      return true;
    },
    {
      message:
        'Curriculum (Edexcel/Cambridge/IB) শুধুমাত্র English Medium এর জন্য প্রযোজ্য',
      path: ['curriculum'],
    },
  );

const createTutorSchema = z.object({
  body: z.object({
    name: z.string(),
    email: z.string().email(),
    password: z.string().min(6),
    phone: z.string(),
    location: z.object({
      shortArea: z.string().min(1, 'এলাকার নাম প্রয়োজন'),
      mapAddress: z.string().min(1, 'পুরো ঠিকানা প্রয়োজন'),
      coordinates: z
        .array(z.number())
        .length(2, 'Coordinates must be [longitude, latitude]'),
      districtId: z.string().optional(),
      districtName: z.string().optional(),
      districtNameBn: z.string().optional(),
      upazilaId: z.string().optional(),
      upazilaName: z.string().optional(),
      upazilaNameBn: z.string().optional(),
    }),
    gender: z.enum(['male', 'female']),
    tutorType: z.array(z.enum(['online', 'offline'])),
    teachingMediums: z.array(z.enum(TeachingMediums)),
    teachingClasses: z.array(z.enum(TeachingClasses)),
    availableDays: z.array(z.enum(DaysOfWeek)),
    experienceYears: z.number().min(0),
    secondaryInfo: educationValidation,
    higherSecondaryInfo: educationValidation,
    bachelorInfo: z.object({
      institute: z.string(),
      discipline: z.enum([
        'engineering',
        'medical',
        'business',
        'science',
        'social science',
        'fine_arts',
      ]),
      major: z.enum(BachelorMajors),
      customMajor: z.string().optional(),
      result: z.string().optional(),
      passingYear: z.string().length(4),
    }),
  }),
});

export const UserValidation = { createTutorSchema };
