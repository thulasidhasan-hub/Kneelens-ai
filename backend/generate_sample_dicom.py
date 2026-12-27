import numpy as np
import pydicom
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, MRImageStorage, generate_uid

# Create synthetic 256x256 knee MRI slice (femur + tibia + meniscus-like shapes)
size = 256
y, x = np.ogrid[:size, :size]
img = np.zeros((size, size), dtype=np.uint16)

# Outer knee soft tissue
tissue = ((x - 128) ** 2 + (y - 128) ** 2) < 95 ** 2
img[tissue] = 450

# Femur (top bone)
femur = ((x - 128) ** 2 / 48 ** 2 + (y - 82) ** 2 / 36 ** 2) < 1
img[femur] = 1600

# Tibia (bottom bone)
tibia = ((x - 128) ** 2 / 52 ** 2 + (y - 172) ** 2 / 34 ** 2) < 1
img[tibia] = 1550

# Medial & lateral meniscus (darker wedges between bones)
medial = ((x - 90) ** 2 / 22 ** 2 + (y - 128) ** 2 / 9 ** 2) < 1
lateral = ((x - 166) ** 2 / 22 ** 2 + (y - 128) ** 2 / 9 ** 2) < 1
img[medial] = 180
img[lateral] = 180

file_meta = FileMetaDataset()
file_meta.MediaStorageSOPClassUID = MRImageStorage
file_meta.MediaStorageSOPInstanceUID = generate_uid()
file_meta.TransferSyntaxUID = ExplicitVRLittleEndian

ds = FileDataset("sample_knee_mri.dcm", {}, file_meta=file_meta, preamble=b"\0" * 128)
ds.PatientName = "ANONYMOUS^KNEELENS"
ds.PatientID = "SYNTH-001"
ds.Modality = "MR"
ds.Rows, ds.Columns = img.shape
ds.PixelSpacing = [0.35, 0.35]  # mm per pixel
ds.SliceThickness = 3.0         # mm
ds.SamplesPerPixel = 1
ds.PhotometricInterpretation = "MONOCHROME2"
ds.BitsAllocated = 16
ds.BitsStored = 16
ds.HighBit = 15
ds.PixelRepresentation = 0
ds.PixelData = img.tobytes()

ds.save_as("sample_knee_mri.dcm", enforce_file_format=True)
print("Created: backend/sample_knee_mri.dcm")