import type { InvitationFormData, ParentInfo, PhoneKey } from '../create/types';
import type { WeddingAccounts } from '@/lib/accountTypes';
import type { WeddingContacts } from '@/lib/contactTypes';

/**
 * `/api/edit/data`가 돌려준 기존 청첩장 데이터(config + 계좌 + 연락처)를 수정 폼이 바로
 * 채울 수 있는 `InvitationFormData`로 변환한다. 이미지는 File이 없고 기존 R2 공개 URL만
 * 있으므로 `mainImage`/`GalleryImage.file`을 null로 두고 previewUrl에 공개 URL을 넣는다
 * (InvitationForm이 File 없는 이미지는 재업로드하지 않고 그대로 재사용한다).
 */

export interface EditInviteConfig {
  title: string;
  content: string;
  groomName: string;
  brideName: string;
  weddingDateTime: string;
  mainImageUrl: string;
  galleryImageUrls: string[];
  groomFatherName: string;
  groomMotherName: string;
  brideFatherName: string;
  brideMotherName: string;
  venueName: string;
  venueHall: string;
  venueAddress: string;
  venueFloor: string;
  venueSubway: string;
  venueLat: number;
  venueLng: number;
  venueMapZoom: number;
  infoSubway: string;
  infoBus: string;
  infoParking: string;
  infoMeal: string;
}

function parent(name: string, account: WeddingAccounts[keyof WeddingAccounts]): ParentInfo {
  return {
    name: name ?? '',
    account: {
      bank: account?.bank ?? '',
      holder: account?.holder ?? '',
      accountNumber: account?.accountNumber ?? '',
    },
  };
}

export function buildFormDataFromInvitation(
  config: EditInviteConfig,
  accounts: WeddingAccounts,
  contacts: WeddingContacts,
): InvitationFormData {
  const phones: Record<PhoneKey, string> = {
    groom: contacts.groom ?? '',
    bride: contacts.bride ?? '',
    groomFather: contacts.groomFather ?? '',
    groomMother: contacts.groomMother ?? '',
    brideFather: contacts.brideFather ?? '',
    brideMother: contacts.brideMother ?? '',
  };

  return {
    mainImage: null,
    mainImagePreviewUrl: config.mainImageUrl || null,
    galleryImages: (config.galleryImageUrls ?? []).map((url, index) => ({
      id: `existing-${index}`,
      file: null,
      previewUrl: url,
    })),
    title: config.title ?? '',
    content: config.content ?? '',
    weddingDateTime: config.weddingDateTime ?? '',
    groomName: config.groomName ?? '',
    brideName: config.brideName ?? '',
    groomOwn: parent(config.groomName, accounts.groom),
    brideOwn: parent(config.brideName, accounts.bride),
    groomFather: parent(config.groomFatherName, accounts.groomFather),
    groomMother: parent(config.groomMotherName, accounts.groomMother),
    brideFather: parent(config.brideFatherName, accounts.brideFather),
    brideMother: parent(config.brideMotherName, accounts.brideMother),
    venueName: config.venueName ?? '',
    venueHall: config.venueHall ?? '',
    venueAddress: config.venueAddress ?? '',
    venueFloor: config.venueFloor ?? '',
    venueSubway: config.venueSubway ?? '',
    venueLat: config.venueLat ?? 0,
    venueLng: config.venueLng ?? 0,
    venueMapZoom: config.venueMapZoom ?? 0,
    phones,
    infoSubway: config.infoSubway ?? '',
    infoBus: config.infoBus ?? '',
    infoParking: config.infoParking ?? '',
    infoMeal: config.infoMeal ?? '',
  };
}
